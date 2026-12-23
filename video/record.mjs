// Records the demo video's screen track: a real browser session on the site (BASE), paced so each scene lasts as
// long as its narration. Writes <out>/screen.webm and <out>/timeline.json (scene start times in seconds).
//   node video/record.mjs <base-url> <out-dir> <durations.json> [model-dir-for-local-runs]
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
const [BASE, OUT, DUR, MODELS] = process.argv.slice(2);
const scenes = Object.fromEntries(JSON.parse(readFileSync(DUR)).map((s) => [s.id, s]));
const W = 1280, H = 720, PAD = 0.7;
mkdirSync(OUT, { recursive: true });
const profile = join(OUT, "profile");

async function context(record) {
  return chromium.launchPersistentContext(profile, { viewport: { width: W, height: H }, deviceScaleFactor: 1,
    ...(record ? { recordVideo: { dir: join(OUT, "raw"), size: { width: W, height: H } } } : {}) });
}
const init = (page) => MODELS && page.addInitScript(() => { globalThis.FURGOOD_MODEL_URL = "/models/model_q4.onnx"; });

// 1. warm-up, not recorded: download and cache the photo model so the recording does not wait on 60 MB
{
  const ctx = await context(false); const p = ctx.pages()[0] || await ctx.newPage(); await init(p);
  await p.goto(BASE); await p.click("#sample-photos"); await p.waitForSelector("#ranked li.lead", { timeout: 300000 });
  await p.evaluate(() => localStorage.clear()); await ctx.close();
}

// 2. the recording
const ctx = await context(true);
const page = ctx.pages()[0] || await ctx.newPage(); await init(page);
const t0 = Date.now(); const timeline = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const smooth = (sel) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ behavior: "smooth", block: "start" }), sel);
const scrollBy = (y) => page.evaluate((y) => window.scrollBy({ top: y, behavior: "smooth" }), y);
async function scene(id, act) {
  const start = (Date.now() - t0) / 1000; timeline.push({ id, start });
  await act();
  const left = start + scenes[id].dur + PAD - (Date.now() - t0) / 1000;
  if (left > 0) await sleep(left * 1000);
}
const card = (html) => page.setContent(`<!doctype html><html><body style="margin:0;height:100vh;display:flex;align-items:center;
  justify-content:center;background:#fbf8f3;font-family:system-ui,-apple-system,sans-serif;color:#1d2b28"><div style="max-width:980px;
  text-align:center">${html}</div></body></html>`);

await scene("title", () => card(`<div style="font-size:76px;font-weight:800;color:#1f6f5c">FurGood</div>
  <div style="font-size:34px;margin-top:18px;line-height:1.3">Lead with the right photo.<br>Sponsor the pets who wait longest.</div>
  <div style="font-size:20px;margin-top:34px;color:#5b6b67">A demo for the PetFinder.my AI Fur Good hackathon on Kaggle · not affiliated with PetFinder.my</div>`));
await scene("hero", async () => { await page.goto(BASE); await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(1500); });
await scene("coach", async () => { await smooth("#coach"); await sleep(1600); await page.click("#sample-photos");
  await page.waitForSelector("#ranked li.lead", { timeout: 120000 }); await sleep(500);
  await page.evaluate(() => document.querySelector("#ranked").scrollIntoView({ behavior: "smooth", block: "center" })); });
await scene("ranked", async () => { await page.hover("#ranked li.lead"); });
await scene("form", async () => { await smooth("#list"); await sleep(1500);
  await page.fill('input[name="name"]', ""); await page.type('input[name="name"]', "Biscuit", { delay: 90 });
  await page.selectOption('select[name="dog"]', "1"); await sleep(400); await page.fill('input[name="age_months"]', "60"); await sleep(400);
  await scrollBy(300); });
await scene("helps", async () => {
  await page.evaluate(() => document.querySelector("#risk").scrollIntoView({ behavior: "smooth", block: "center" })); await sleep(1400);
  await page.fill('textarea[name="description"]', "Biscuit is a calm five-year-old who walks well on a lead, waits politely for food and loves a slow evening " +
    "stroll. He was found near a market in Petaling Jaya and has lived with a foster family and two cats for three months without trouble. " +
    "He is house-trained, vaccinated and dewormed, sleeps through the night and greets visitors with a wagging tail. He would suit a quiet " +
    "home with a garden, and his foster family can tell you all about his habits."); await sleep(600);
  await page.evaluate(() => document.querySelector("#risk").scrollIntoView({ behavior: "smooth", block: "center" })); });
await scene("queue", async () => { await page.click("#add-to-queue"); await sleep(600); await smooth("#queue"); });
await scene("sponsor", async () => { const b = page.locator("#cards .card").first().locator("button");
  await sleep(800); await b.nth(0).click(); await sleep(1800); await b.nth(1).click(); await sleep(1200);
  await page.locator("#cards .card").nth(1).locator("button").nth(0).click(); await sleep(600); await smooth("#queue"); });
await scene("cost", async () => { await smooth("#how"); });
await scene("numbers", () => card(`<div style="font-size:30px;font-weight:700;margin-bottom:26px">From the public Kaggle notebook (cross-validated)</div>
  <table style="font-size:26px;margin:auto;border-collapse:collapse;text-align:left">
  <tr><td style="padding:8px 26px">Photo appeal RMSE</td><td><b>17.39</b> vs 20.59 (mean)</td></tr>
  <tr><td style="padding:8px 26px">Picks the better photo</td><td><b>73.5%</b> of clear pairs</td></tr>
  <tr><td style="padding:8px 26px">Long-stay AUC, with photo</td><td><b>0.80</b> (0.76 without)</td></tr>
  <tr><td style="padding:8px 26px">Top-20% risk group</td><td><b>63%</b> long-stayers (base rate 28%)</td></tr></table>`));
await scene("end", () => card(`<div style="font-size:64px;font-weight:800;color:#1f6f5c">FurGood</div>
  <div style="font-size:26px;margin-top:20px">Open source · Apache-2.0 · runs in your browser</div>
  <div style="font-size:20px;margin-top:30px;color:#5b6b67">Payments in the demo are simulated; demo pets are fictional.<br>Not affiliated with or endorsed by PetFinder.my.</div>`));
const total = (Date.now() - t0) / 1000;
const video = page.video(); await ctx.close();
renameSync(await video.path(), join(OUT, "screen.webm"));
rmSync(join(OUT, "raw"), { recursive: true, force: true });
writeFileSync(join(OUT, "timeline.json"), JSON.stringify({ total, timeline }, null, 1));
console.log(JSON.stringify({ total, scenes: timeline.length }));
