// Live check of a deployed copy: the page loads, the photo model downloads from Hugging Face under the real headers
// (CSP, COOP/COEP, the deployed origin), the 4 sample photos get ranked, and there are no console errors.
//   node scripts/live-check.mjs https://furgood.atrosen1.workers.dev/ [screenshot.png]
import { chromium } from "playwright";
const [url, shot] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 200)));
const t = Date.now(); await p.goto(url); await p.waitForSelector("#risk .pct");
await p.click("#sample-photos");
await p.waitForFunction(() => document.querySelector("#ranked li.lead") || /could not/.test(document.querySelector("#coach-status").textContent), null, { timeout: 240000 });
const r = { seconds: (Date.now() - t) / 1000, isolated: await p.evaluate(() => crossOriginIsolated),
  ranked: await p.locator("#ranked li").count(), status: await p.textContent("#coach-status"), errors: errs };
if (shot) await p.screenshot({ path: shot, fullPage: true });
await b.close(); console.log(JSON.stringify(r, null, 1));
if (r.ranked < 2 || errs.length) process.exit(1);
