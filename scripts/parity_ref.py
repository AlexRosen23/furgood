"""Reference embeddings and head scores for the parity check, computed the way the notebook does it:
PIL bicubic resize of the shortest side to 224, centre crop, ImageNet normalisation, CLS + mean patch tokens,
averaged with the mirror image. Runs the fp32 ONNX export (onnxruntime) in place of PyTorch.
    python -I scripts/parity_ref.py <model.onnx> <out.json> <image>...
"""
import json, sys
import numpy as np
from PIL import Image
import onnxruntime as ort

MEAN, STD, SIZE = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32), 224


def tensor(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    s = SIZE / min(w, h)
    im = im.resize((max(SIZE, round(w * s)), max(SIZE, round(h * s))))
    w, h = im.size
    l, t = (w - SIZE) // 2, (h - SIZE) // 2
    a = (np.asarray(im.crop((l, t, l + SIZE, t + SIZE)), np.float32) / 255.0 - MEAN) / STD
    return a.transpose(2, 0, 1)


def main(model, out, *images):
    sess = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
    head = json.load(open("site/data/photo_appeal_head.json"))
    res = {}
    for p in images:
        x = tensor(p)[None]
        hs = sess.run(["last_hidden_state"], {"pixel_values": np.concatenate([x, x[..., ::-1].copy()])})[0]
        f = np.concatenate([hs[:, 0], hs[:, 1:].mean(1)], 1).mean(0)
        z = np.concatenate([f, np.zeros(len(head["coef"]) - len(f))])
        s = head["intercept"] + float(((z - head["mean"]) / head["scale"]) @ np.array(head["coef"]))
        res[p] = {"score": min(head["clip"][1], max(head["clip"][0], s)), "emb": f.round(5).tolist()}
    json.dump(res, open(out, "w"))
    print({k: round(v["score"], 2) for k, v in res.items()})


if __name__ == "__main__":
    main(*sys.argv[1:])
