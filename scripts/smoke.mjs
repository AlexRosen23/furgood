// Headless smoke test: the page loads, the risk estimate renders, the queue renders, a simulated sponsorship
// updates the totals, no console errors. The photo model itself is not downloaded here: a stand-in scores photos so
// the coach's own steps can be checked (a photo the browser can't open, two rankings at once, the lead photo's card).
import { chromium } from "playwright";
import { serve } from "./serve.mjs";
const srv = await serve();
const url = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const STAND_IN = `return new Promise((ok) => setTimeout(() => ok(new Float32Array(1536).fill(bitmap.width / 1e4)), 80));`;
await page.route("**/js/models.js", async (route) => {
  const body = (await (await route.fetch()).text())
    .replace(/export function loadPhotoModel\([^)]*\)[^{]*\{\}\) \{/, "$& return Promise.resolve({});")
    .replace("export async function embedImage(bitmap) {", `$& ${STAND_IN}`);
  route.fulfill({ body, contentType: "text/javascript" });
});
await page.goto(url);
await page.waitForSelector("#risk .pct");
const pct = await page.textContent("#risk .pct");
const cards = await page.locator("#cards .card").count();
await page.locator("#cards .card button").first().click();
const totals = await page.textContent("#totals");
await page.fill('input[name="photos"]', "8");
const pct2 = await page.textContent("#risk .pct");
// the monthly cap: 5 weeks on one pet stops at RM 240 and the buttons go away
for (let i = 0; i < 5; i++) { const b = page.locator("#cards .card").first().locator("button").nth(1); if (await b.count()) await b.click(); }
const capped = await page.locator("#cards .card", { hasText: "Fully sponsored" }).count();

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const photo = (name, ok = true) => ({ name, mimeType: ok ? "image/png" : "image/heic", buffer: ok ? png : Buffer.from("not an image") });
const coach = async () => { await page.waitForFunction(() => !/…$/.test(document.querySelector("#coach-status").textContent), null, { timeout: 5000 }).catch(() => {});
  return { status: await page.textContent("#coach-status"), ranked: await page.locator("#ranked li").count() }; };
await page.setInputFiles("#photos", [photo("a.png"), photo("b.heic", false), photo("c.png")]);
const withUnreadable = await coach();
await page.setInputFiles("#photos", [photo("a.png"), photo("b.png"), photo("c.png")]);
await page.setInputFiles("#photos", [photo("d.png"), photo("e.png")]);
await page.waitForTimeout(1000);
const twoAtOnce = await coach();
await page.click("#sample-photos");
await page.waitForFunction(() => /^Ranked 4/.test(document.querySelector("#coach-status").textContent), null, { timeout: 5000 }).catch(() => {});
await page.fill('input[name="name"]', "Smoke Cat");
await page.click("#add-to-queue");
const cardPhoto = await page.locator("#cards .card", { hasText: "Smoke Cat" }).locator("img").getAttribute("src");
if (process.argv[2]) await page.screenshot({ path: process.argv[2], fullPage: true });
await browser.close(); srv.close();
console.log(JSON.stringify({ pct, pct2, cards, totals, capped, withUnreadable, twoAtOnce, cardPhoto, errors }));
if (withUnreadable.ranked !== 2 || !/b\.heic/.test(withUnreadable.status) || twoAtOnce.ranked !== 2 || !cardPhoto.startsWith("img/samples/") ||
  errors.length || cards < 8 || !/RM 8/.test(totals) || capped < 1) process.exit(1);
