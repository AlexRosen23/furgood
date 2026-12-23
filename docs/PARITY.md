# Browser parity check

Does the in-browser photo model give the same answers as the notebook? `scripts/parity_ref.py` scores 12 demo photos
the notebook's way (PIL bicubic resize and centre crop, fp32 DINOv2 through onnxruntime, CLS + mean patch tokens,
averaged with the mirror image, the exported ridge head). `scripts/parity.mjs` scores the same photos with the page's
own code in headless Chromium (canvas resize, onnxruntime-web 1.31.1 WASM, 4 threads, cross-origin isolated).

| ONNX file | size | Spearman of the 12 scores | max score difference | min embedding cosine |
|---|---|---|---|---|
| model.onnx (fp32) | 347 MB | 1.000 | 2.3 | 0.967 |
| model_fp16.onnx | 173 MB | 1.000 | 2.3 | 0.967 |
| model_q4.onnx (shipped) | 60 MB | 0.986 | 3.8 | 0.910 |
| model_quantized.onnx (int8) | 91 MB | 0.364 | 25.0 | 0.076 |

The fp32 and fp16 files match the notebook. The remaining gap of about 2 points comes from canvas resampling
against PIL's. The 4-bit file keeps the ranking (Spearman 0.986) at a sixth of the download, so the site uses it.
The 8-bit `model_quantized.onnx` breaks DINOv2's features (Spearman 0.36) and must not be used.

**Re-run on the final site photos (resized to 720 px):** `model_q4.onnx` Spearman 0.993, max score difference 2.9
points, min cosine 0.924; `model_quantized.onnx` Spearman 0.273. The demo pets' appeal scores in `site/data/pets.json`
are the 4-bit model's scores from this run.

Run it again with `node scripts/parity.mjs <dir>/model_q4.onnx <ref.json>`, after
`python -I scripts/parity_ref.py <dir>/model.onnx <ref.json> site/img/samples/*.jpg site/img/pets/*.jpg`.
The model files come from `onnx-community/dinov2-base` on Hugging Face and stay outside git.
