// Browser parity: embed the demo photos with the page's own code (onnxruntime-web, quantized DINOv2, canvas
// preprocessing) and compare the head scores with the Python reference (PIL + fp32 ONNX, the notebook's pipeline).
//   node scripts/parity.mjs <dir>/model_quantized.onnx <parity_ref.json>   (the model file stays outside git)
import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { chromium } from "playwright";
import { serve } from "./serve.mjs";
const [model, refPath] = process.argv.slice(2);
process.env.FURGOOD_MODEL_DIR = dirname(model);
const ref = JSON.parse(readFileSync(refPath));
const srv = await serve();
const browser = await chromium.launch();
const page = await browser.newPage();
await page.addInitScript((u) => { globalThis.FURGOOD_MODEL_URL = u; }, `/models/${basename(model)}`);
page.on("pageerror", (e) => console.error("pageerror", String(e)));
await page.goto(`http://127.0.0.1:${srv.address().port}/`);
const paths = Object.keys(ref).map((p) => p.replace(/^site\//, ""));
const t0 = Date.now();
const got = await page.evaluate(async (paths) => {
  const m = await import("./js/models.js");
  const head = await (await fetch("data/photo_appeal_head.json")).json();
  await m.loadPhotoModel();
  const out = {};
  for (const p of paths) {
    const emb = await m.embedImage(await createImageBitmap(await (await fetch(p)).blob()));
    out[p] = { score: m.scoreHead(head, m.headInput(head, emb)), emb: Array.from(emb) };
  }
  return { out, isolated: self.crossOriginIsolated };
}, paths);
await browser.close(); srv.close();
const rank = (a) => { const s = [...a].map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]); const r = []; s.forEach(([, i], k) => (r[i] = k)); return r; };
const cos = (a, b) => { let d = 0, x = 0, y = 0; a.forEach((v, i) => { d += v * b[i]; x += v * v; y += b[i] * b[i]; }); return d / Math.sqrt(x * y); };
const keys = Object.keys(ref), py = keys.map((k) => ref[k].score), js = keys.map((k) => got.out[k.replace(/^site\//, "")].score);
const rp = rank(py), rj = rank(js), n = keys.length;
const rho = 1 - (6 * rp.reduce((a, v, i) => a + (v - rj[i]) ** 2, 0)) / (n * (n * n - 1));
const cosines = keys.map((k) => cos(ref[k].emb, got.out[k.replace(/^site\//, "")].emb));
const res = { n, spearman: +rho.toFixed(4), max_abs_score_diff: +Math.max(...py.map((v, i) => Math.abs(v - js[i]))).toFixed(3),
  min_embedding_cosine: +Math.min(...cosines).toFixed(4), crossOriginIsolated: got.isolated, seconds: (Date.now() - t0) / 1000,
  rows: keys.map((k, i) => [k.replace(/^site\/img\//, ""), +py[i].toFixed(2), +js[i].toFixed(2)]) };
console.log(JSON.stringify(res, null, 1));
if (rho < 0.95 || res.max_abs_score_diff > 5) process.exit(1); // the bar: ranking kept, scores within 5 points
