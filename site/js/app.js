import { scoreHead, headInput, predictTrees, formVector, loadPhotoModel, embedImage } from "./models.js";

const $ = (s) => document.querySelector(s);
const CARE_PER_DAY = 8; // RM: an assumed daily cost of food + basic care, set by each shelter in a real deployment
const STORE = "furgood-demo-v1";
let head, form, pets, config, leadAppeal = null;

const load = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });

function toast(msg) {
  const t = Object.assign(document.createElement("div"), { className: "toast", textContent: msg, role: "status" });
  document.body.append(t);
  setTimeout(() => t.remove(), 3800);
}

// ------------------------------------------------------------------ 1. photo coach
let ranking = 0; // the newest ranking wins: an older one still running stops instead of adding its photos to the list
async function rankPhotos(items) {
  const run = ++ranking, stale = () => run !== ranking;
  const status = $("#coach-status"), bar = $("#model-progress"), list = $("#ranked");
  bar.hidden = true;
  if (items.length < 2) { status.textContent = "Add at least two photos to compare."; return; }
  list.innerHTML = "";
  status.textContent = "Loading the photo model (about 60 MB the first time, then cached)…";
  bar.hidden = false;
  try {
    await loadPhotoModel((f) => { bar.firstElementChild.style.width = `${Math.round(f * 100)}%`; });
  } catch (e) {
    if (stale()) return;
    status.textContent = `The photo model could not load (${e.message}). Check the connection and try again.`;
    bar.hidden = true;
    return;
  }
  if (stale()) return;
  bar.hidden = true;
  const scored = [], unreadable = [];
  for (let i = 0; i < items.length; i++) {
    status.textContent = `Looking at photo ${i + 1} of ${items.length}…`;
    let bmp;
    try { bmp = await createImageBitmap(items[i].blob); } catch { unreadable.push(items[i].name); continue; } // e.g. HEIC in Chrome
    if (stale()) return;
    try {
      scored.push({ ...items[i], score: scoreHead(head, headInput(head, await embedImage(bmp))) });
    } catch (e) {
      if (!stale()) status.textContent = `The photo model stopped working (${e.message}). Reload the page and try again.`;
      return;
    }
    if (stale()) return;
  }
  if (stale()) return;
  const skipped = unreadable.length ? ` This browser could not open ${unreadable.join(", ")}: save as JPEG or PNG and add again.` : "";
  if (scored.length < 2) { status.textContent = `Add at least two photos to compare.${skipped}`; return; }
  scored.sort((a, b) => b.score - a.score);
  const lo = scored.at(-1).score, hi = scored[0].score;
  scored.forEach((s, i) => {
    const li = document.createElement("li");
    if (i === 0) li.className = "lead";
    const rel = hi > lo ? (s.score - lo) / (hi - lo) : 1;
    li.innerHTML = `${i === 0 ? '<span class="badge">Lead photo</span>' : ""}<img alt="">` +
      `<div class="meta">#${i + 1}${i === 0 ? " · put this one first" : ""}<div class="bar"><i style="width:${Math.round(15 + 85 * rel)}%"></i></div></div>`;
    li.querySelector("img").src = s.url;
    list.append(li);
  });
  leadAppeal = scored[0].score;
  status.textContent = `Ranked ${scored.length} photos. The lead photo's appeal now feeds the long-stay estimate below.${skipped}`;
  updateRisk();
}

function filesToItems(files) {
  return [...files].filter((f) => f.type.startsWith("image/")).slice(0, 8)
    .map((f) => ({ blob: f, url: URL.createObjectURL(f), name: f.name }));
}

// ------------------------------------------------------------------ 2. long-stay risk
function fieldsFrom(formEl) {
  const d = Object.fromEntries(new FormData(formEl));
  const num = (k) => Number(d[k]);
  return {
    dog: num("dog"), age_months: num("age_months"), male: num("male"), maturity_size: num("maturity_size"),
    fur_length: num("fur_length"), vaccinated: num("vaccinated"), dewormed: num("dewormed"),
    sterilized: num("sterilized"), health: num("health"), quantity: num("quantity"), fee: num("fee"),
    photos: num("photos"), videos: num("videos"),
    desc_words: (d.description || "").trim().split(/\s+/).filter(Boolean).length,
    has_name: (d.name || "").trim() ? 1 : 0,
    mixed_breed: d.breed === "mixed" ? 1 : 0, pure_breed: d.breed === "pure" ? 1 : 0,
    rescuer_listings: num("rescuer_listings"),
    photo_appeal: num("photos") > 0 && leadAppeal !== null ? leadAppeal : null,
    _name: (d.name || "").trim() || "This pet",
  };
}

const risk = (f) => predictTrees(form, formVector(form, f));

function band(p) {
  const dec = form.oof_deciles || [];
  const above = dec.filter((q) => p > q).length * 10;
  return { above, high: p >= (dec[7] ?? 0.5), low: p < (dec[3] ?? 0.2) };
}

function whatHelps(f) {
  const p0 = risk(f);
  const tries = [
    ["Add 3 more photos", { photos: f.photos + 3 }],
    ["Write a longer description (about 80 more words)", { desc_words: f.desc_words + 80 }],
    ["Sterilise before listing", f.sterilized !== 1 ? { sterilized: 1 } : null],
    ["Vaccinate before listing", f.vaccinated !== 1 ? { vaccinated: 1 } : null],
    ["Add a short video", f.videos === 0 ? { videos: 1 } : null],
    ["List without an adoption fee", f.fee > 0 ? { fee: 0 } : null],
  ];
  return tries.filter(([, ch]) => ch).map(([label, ch]) => [label, p0 - risk({ ...f, ...ch })])
    .filter(([, d]) => d >= 0.01).sort((a, b) => b[1] - a[1]).slice(0, 3);
}

function updateRisk() {
  const f = fieldsFrom($("#pet-form"));
  const p = risk(f), b = band(p);
  const el = $("#risk");
  el.className = `risk ${b.high ? "high" : b.low ? "low" : ""}`;
  el.innerHTML = `<span class="pct">${Math.round(p * 100)}%</span> chance ${escapeHtml(f._name)} is still waiting after 100 days ` +
    `<br><small>Higher than about ${b.above}% of listings${b.high ? ": a sponsorship priority." : "."}` +
    `${f.photo_appeal === null ? " Rank photos in the coach above to include the lead photo." : ""}</small>`;
  const helps = whatHelps(f);
  $("#what-helps").innerHTML = helps.length
    ? helps.map(([l, d]) => `<li>${l}: about <strong>${Math.round(d * 100)} points</strong> lower</li>`).join("")
    : "<li>No single change on this list lowers the estimate much. The queue is where this pet needs help.</li>";
}

function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// ------------------------------------------------------------------ 3. sponsorship queue (simulated)
function state() {
  try { return JSON.parse(localStorage.getItem(STORE)) || { sponsored: {}, added: [] }; } catch { return { sponsored: {}, added: [] }; }
}
function save(s) { localStorage.setItem(STORE, JSON.stringify(s)); }

function renderQueue() {
  const s = state();
  const all = [...pets, ...s.added].map((p) => ({ ...p, p: risk(p.fields) }));
  all.sort((a, b) => b.p - a.p);
  const raised = Object.values(s.sponsored).reduce((a, v) => a + v, 0);
  $("#totals").innerHTML = `<div><b>RM ${raised.toLocaleString()}</b>sponsored (simulated)</div>` +
    `<div><b>${Math.floor(raised / CARE_PER_DAY)}</b>days of care covered</div>` +
    `<div><b>${all.filter((x) => band(x.p).high).length}</b>high-risk pets in the queue</div>`;
  const cards = $("#cards");
  cards.innerHTML = "";
  for (const pet of all) {
    const b = band(pet.p), got = s.sponsored[pet.id] || 0, goal = CARE_PER_DAY * 30;
    const c = document.createElement("article");
    c.className = "card";
    c.innerHTML = `<img alt="" loading="lazy"><div class="body"><h3></h3>
      <span class="tag ${b.high ? "" : "low"}">${Math.round(pet.p * 100)}% likely to wait 100+ days${b.high ? " · priority" : ""}</span>
      <span class="desc"></span>
      <span>RM ${got} of RM ${goal} this month (simulated)</span><div class="sp"><i style="width:${Math.min(100, (100 * got) / goal)}%"></i></div>
      <div class="btns">${got >= goal ? '<span class="tag low">Fully sponsored this month: gifts go to the next pet</span>' :
      `<button class="btn small" data-amt="${CARE_PER_DAY}">Sponsor a day · RM ${CARE_PER_DAY}</button>
      <button class="btn small ghost" data-amt="${CARE_PER_DAY * 7}">A week · RM ${CARE_PER_DAY * 7}</button>`}</div></div>`;
    c.querySelector("img").src = pet.photo || "img/pet-placeholder.svg";
    c.querySelector("h3").textContent = pet.name;
    c.querySelector(".desc").textContent = pet.blurb || "";
    c.querySelectorAll("button").forEach((btn) => btn.addEventListener("click", () => {
      const st = state();
      const amt = Math.min(Number(btn.dataset.amt), goal - (st.sponsored[pet.id] || 0)); // a pet's monthly goal caps it
      if (amt <= 0) return renderQueue();
      st.sponsored[pet.id] = (st.sponsored[pet.id] || 0) + amt;
      save(st);
      toast(`Simulated: RM ${amt} toward ${pet.name}'s care. No payment was taken.`);
      renderQueue();
    }));
    cards.append(c);
  }
}

// ------------------------------------------------------------------ wiring
async function main() {
  [head, form, pets, config] = await Promise.all([load("data/photo_appeal_head.json"),
    load("data/long_stay_form_model.json"), load("data/pets.json"), load("data/config.json")]);
  document.querySelectorAll('[data-model="auc"]').forEach((e) => { e.textContent = form.auc.toFixed(2); });
  if (config.notebook) $("#nb-link").href = config.notebook;

  const drop = $("#drop"), input = $("#photos");
  input.addEventListener("change", () => rankPhotos(filesToItems(input.files)));
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
  drop.addEventListener("drop", (e) => { e.preventDefault(); rankPhotos(filesToItems(e.dataTransfer.files)); });
  $("#sample-photos").addEventListener("click", async () => {
    try {
      rankPhotos(await Promise.all((config.samples || []).map(async (u) => {
        const res = await fetch(u);
        if (!res.ok) throw new Error(u);
        return { blob: await res.blob(), url: u, name: u };
      })));
    } catch { $("#coach-status").textContent = "The sample photos could not load. Check the connection and try again."; }
  });

  $("#pet-form").addEventListener("input", updateRisk);
  $("#add-to-queue").addEventListener("click", () => {
    const f = fieldsFrom($("#pet-form"));
    const st = state();
    const lead = $("#ranked li.lead img")?.getAttribute("src"); // .src would be the full URL, never "img/…"
    st.added.push({ id: `you-${Date.now()}`, name: f._name, photo: lead?.startsWith("img/") ? lead : null,
      blurb: "Added by you in this demo", fields: f });
    save(st);
    renderQueue();
    toast(`${f._name} is in the sponsorship queue.`);
    location.hash = "#queue";
  });
  $("#reset").addEventListener("click", () => { localStorage.removeItem(STORE); renderQueue(); toast("Demo reset."); });
  updateRisk();
  renderQueue();
}

main().catch((e) => { $("#coach-status").textContent = `Could not start: ${e.message}`; });
