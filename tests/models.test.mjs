import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { predictTrees, scoreHead, headInput, poolTokens, formVector } from "../site/js/models.js";

const j = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));

test("tree walk matches LightGBM's own probabilities, missing photo included", () => {
  const m = j("../site/data/long_stay_form_model.json"), par = j("./fixtures/form_parity.json");
  assert.ok(par.X.some((r) => r.at(-1) === null));
  par.X.forEach((x, i) => assert.ok(Math.abs(predictTrees(m, x) - par.p[i]) < 1e-6, `row ${i}`));
});

test("photo head matches the Python reference", () => {
  const h = j("../site/data/photo_appeal_head.json"), par = j("./fixtures/head_parity.json");
  par.X.forEach((x, i) => assert.ok(Math.abs(scoreHead(h, x) - par.p[i]) < 1e-6));
  assert.equal(headInput(h, new Float32Array(1536).fill(1)).length, 1548);
  assert.throws(() => scoreHead(h, [1, 2, 3]));
});

test("CLS + mean patch pooling", () => {
  const D = 2, T = 3; // [B=1, T=3, D=2]: CLS (1,2), patches (3,4) and (5,6)
  const f = poolTokens(new Float32Array([1, 2, 3, 4, 5, 6]), [1, T, D], 0);
  assert.deepEqual([...f], [1, 2, 4, 5]);
});

test("form vector follows the model's feature order and keeps nulls", () => {
  const m = { features: ["a", "b", "photo_appeal"] };
  assert.deepEqual(formVector(m, { b: 2, a: 1, photo_appeal: null }), [1, 2, null]);
});
