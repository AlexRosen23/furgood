#!/usr/bin/env python3
"""Deploy site/ as a Cloudflare Workers static-assets project with the cf CLI (free plan, no Worker code).
   python3 scripts/deploy.py [--dry-run]
Writes the Build Output (.cloudflare/output/v0) by hand: config.json, worker.config.json, the assets and a _headers
file (cross-origin isolation for multi-threaded WASM, plus basic hardening). No secrets are involved."""
import json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".cloudflare" / "output" / "v0"
W = OUT / "workers" / "default"
HEADERS = """/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: credentialless
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self' blob: https://cdn.jsdelivr.net 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdn.jsdelivr.net; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'
/data/*
  Cache-Control: public, max-age=300
"""


def main() -> int:
    shutil.rmtree(ROOT / ".cloudflare", ignore_errors=True)
    shutil.copytree(ROOT / "site", W / "assets")
    (W / "assets" / "_headers").write_text(HEADERS)
    (OUT / "config.json").write_text(json.dumps({"buildContext": {"isPreview": False, "mode": "production"}}))
    (W / "worker.config.json").write_text(json.dumps({
        "name": "furgood", "compatibilityDate": "2026-12-01",
        "assets": {"htmlHandling": "auto-trailing-slash", "notFoundHandling": "none"},
        "workersDev": True, "previewUrls": False}))
    cmd = ["cf", "deploy", "--prebuilt", "--mode", "production"] + (["--dry-run"] if "--dry-run" in sys.argv else [])
    return subprocess.run(cmd, cwd=ROOT).returncode


if __name__ == "__main__":
    sys.exit(main())
