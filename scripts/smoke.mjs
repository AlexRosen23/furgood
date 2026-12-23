// Headless smoke test: the page loads, the risk estimate renders, the queue renders, a simulated sponsorship
// updates the totals, no console errors. The photo model itself is not downloaded here.
import { chromium } from "playwright";
import { serve } from "./serve.mjs";
const srv = await serve();
const url = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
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
if (process.argv[2]) await page.screenshot({ path: process.argv[2], fullPage: true });
await browser.close(); srv.close();
console.log(JSON.stringify({ pct, pct2, cards, totals, capped, errors }));
if (errors.length || cards < 8 || !/RM 8/.test(totals) || capped < 1) process.exit(1);
