// Minimal static server for tests and recordings, with the same COOP/COEP headers as the deployed site.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../site/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
export function serve(port = 0) {
  const srv = createServer(async (req, res) => {
    let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "");
    if (p === "" || p.endsWith("/")) p += "index.html";
    if (p.includes("..")) { res.writeHead(400).end(); return; }
    // tests only: /models/* comes from FURGOOD_MODEL_DIR (the ONNX files stay outside git)
    const base = p.startsWith("models/") && process.env.FURGOOD_MODEL_DIR ? process.env.FURGOOD_MODEL_DIR : ROOT;
    if (base !== ROOT) p = p.slice("models/".length);
    try {
      const body = await readFile(join(base, p));
      res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream",
        "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "credentialless" });
      res.end(body);
    } catch { res.writeHead(404).end("not found"); }
  });
  return new Promise((ok) => srv.listen(port, "127.0.0.1", () => ok(srv)));
}
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const s = await serve(Number(process.argv[2] || 8787));
  console.log(`http://127.0.0.1:${s.address().port}/`);
}
