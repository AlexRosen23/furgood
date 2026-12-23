// FurGood models, all run in the visitor's browser: no photo or listing ever leaves the device.
//
// 1. Photo appeal: DINOv2-base (ONNX, loaded from Hugging Face) -> [CLS, mean patch token] averaged with the mirror
//    image -> a ridge head trained on the Pawpularity data (photo_appeal_head.json). Used to RANK photos only.
// 2. Long-stay risk: LightGBM trees over the listing-form fields + the lead photo's appeal score
//    (long_stay_form_model.json): p = sigmoid(sum of leaf values).
// The Python side (furgood.py in the Kaggle notebook) trains and exports both; tests/parity checks the maths.

export const ORT_VERSION = "1.31.1";
export const ORT_URL = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/ort.min.mjs`;
export const DINOV2_URL = "https://huggingface.co/onnx-community/dinov2-base/resolve/main/onnx/model_q4.onnx";
export const SIZE = 224;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

// ---------------------------------------------------------------- photo appeal head (pure maths, unit-tested)
export function scoreHead(head, features) {
  // (x - mean) / scale . coef + intercept, clipped; features = embedding (1536) + 12 composition flags (zeros)
  const n = head.coef.length;
  if (features.length !== n) throw new Error(`head expects ${n} features, got ${features.length}`);
  let s = head.intercept;
  for (let i = 0; i < n; i++) s += ((features[i] - head.mean[i]) / head.scale[i]) * head.coef[i];
  const [lo, hi] = head.clip || [1, 100];
  return Math.min(hi, Math.max(lo, s));
}

export function headInput(head, embedding) {
  const x = new Float64Array(head.coef.length);
  x.set(embedding.subarray ? embedding.subarray(0, Math.min(embedding.length, x.length)) : embedding);
  return x; // the 12 flags stay 0: the browser cannot see them, exactly as the long-stay transfer was trained
}

// ---------------------------------------------------------------- LightGBM trees (pure maths, unit-tested)
function walk(node, x) {
  let n = node;
  while (n.v === undefined) {
    const v = x[n.f];
    const nan = v === null || v === undefined || Number.isNaN(v);
    let miss = false;
    if (n.z === "NaN") miss = nan;
    else if (n.z === "Zero") miss = nan || Math.abs(v) <= 1e-35;
    const left = miss ? n.m === "left" : (nan ? 0 : v) <= n.t;
    n = left ? n.l : n.r;
  }
  return n.v;
}

export function predictTrees(model, x) {
  let raw = 0;
  for (const t of model.trees) raw += walk(t, x);
  return 1 / (1 + Math.exp(-raw));
}

export function formVector(model, fields) {
  return model.features.map((f) => (fields[f] === undefined ? null : fields[f]));
}

// ---------------------------------------------------------------- image -> tensor (browser only)
export function pixelTensor(source, width, height, flip = false) {
  // shortest side to 224, centre crop 224 (the training preprocessing), ImageNet normalisation, CHW float32
  const m = Math.min(width, height);
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(SIZE, SIZE) : Object.assign(
    document.createElement("canvas"), { width: SIZE, height: SIZE });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (flip) { ctx.translate(SIZE, 0); ctx.scale(-1, 1); }
  ctx.drawImage(source, (width - m) / 2, (height - m) / 2, m, m, 0, 0, SIZE, SIZE);
  const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const out = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    for (let c = 0; c < 3; c++) out[c * SIZE * SIZE + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  }
  return out;
}

export function poolTokens(hidden, dims, item) {
  // hidden: last_hidden_state data, dims [B, T, D] -> [CLS, mean of patch tokens] for batch item `item`
  const [, T, D] = dims;
  const f = new Float32Array(2 * D);
  const base = item * T * D;
  for (let d = 0; d < D; d++) f[d] = hidden[base + d];
  for (let t = 1; t < T; t++) for (let d = 0; d < D; d++) f[D + d] += hidden[base + t * D + d];
  for (let d = 0; d < D; d++) f[D + d] /= T - 1;
  return f;
}

let sessionPromise = null;
export function loadPhotoModel(onProgress = () => {}) {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import(ORT_URL);
      ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      const bytes = await fetchWithProgress(globalThis.FURGOOD_MODEL_URL || DINOV2_URL, onProgress); // override: tests
      const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
      return { ort, session };
    })();
    sessionPromise.catch(() => { sessionPromise = null; });
  }
  return sessionPromise;
}

async function fetchWithProgress(url, onProgress) {
  const cache = "caches" in self ? await caches.open("furgood-models-v1") : null;
  let res = cache ? await cache.match(url) : undefined;
  if (!res) {
    // no Referer: Hugging Face answers 404 (with no CORS header) to requests referred from *.workers.dev pages
    res = await fetch(url, { mode: "cors", referrerPolicy: "no-referrer" });
    if (!res.ok) throw new Error(`model download failed: HTTP ${res.status}`);
    if (cache) { try { await cache.put(url, res.clone()); } catch { /* quota: just don't cache */ } }
  }
  const total = Number(res.headers.get("content-length")) || 60e6;
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(1, got / total));
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return buf;
}

export async function embedImage(bitmap) {
  const { ort, session } = await loadPhotoModel();
  const a = pixelTensor(bitmap, bitmap.width, bitmap.height, false);
  const b = pixelTensor(bitmap, bitmap.width, bitmap.height, true);
  const both = new Float32Array(a.length * 2);
  both.set(a); both.set(b, a.length);
  const input = new ort.Tensor("float32", both, [2, 3, SIZE, SIZE]);
  const out = await session.run({ [session.inputNames[0]]: input });
  const h = out.last_hidden_state || out[session.outputNames[0]];
  const f0 = poolTokens(h.data, h.dims, 0), f1 = poolTokens(h.data, h.dims, 1);
  for (let i = 0; i < f0.length; i++) f0[i] = (f0[i] + f1[i]) / 2;
  return f0;
}
