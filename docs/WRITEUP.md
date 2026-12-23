# FurGood: lead with the right photo, sponsor the pets who wait longest

**Live demo:** https://furgood.atrosen1.workers.dev · **Video:** https://youtu.be/c1x0Ojejn-k ·
**Notebook:** https://www.kaggle.com/code/alexrosen23/furgood-photo-appeal-and-long-stay-risk ·
**Code (Apache-2.0):** https://github.com/AlexRosen23/furgood

## The problem
Every day a pet waits costs a shelter food, vaccines and space. In PetFinder.my's adoption data, 28% of listed pets
were still waiting after 100 days. Two things move those odds: the photo that leads the listing, and money to cover
care while the pet waits. FurGood puts both in one free tool a rescuer can use from a phone.

## What FurGood does
1. **Photo coach.** A rescuer adds two to eight photos of a pet. FurGood ranks them and marks the lead photo. It
   deliberately shows a ranking and never a score: the model orders photos well and predicts absolute appeal poorly
   (see the error analysis below).
2. **Long-stay risk.** The rescuer fills in the usual listing fields, and the lead photo's appeal is added
   automatically. FurGood estimates the chance the pet is still waiting after 100 days and lists the changes that
   would lower it most, such as a fuller description, more photos or a video.
3. **Sponsor a wait.** The highest-risk pets go to the top of a sponsorship queue. Supporters cover days of care
   (RM 8 a day in the demo), and totals show ringgit raised and days covered.

**Both models run in the visitor's browser.** DINOv2 runs on onnxruntime-web (WASM), and the LightGBM trees are
walked in JavaScript. No photo or listing is uploaded, and the site is plain static files.

## Who pays, and how money reaches rescuers
Supporters pay. They are people who want a gift to buy a concrete thing, such as "a week of care for Kopi", and
who are more motivated by a named pet than by a general "Donate" button. In a live deployment each shelter or
rescuer connects its own payment account (for example a Stripe or a local FPX gateway), so a gift goes straight
from the supporter to the rescuer. FurGood never holds money. PetFinder.my could run it as a feature of its
listings and route gifts to the listing's owner the same way.

**Simulated in this demo:** every payment (the buttons only add to a total in the browser's localStorage); the
eight demo pets (fictional stories, CC0 or public-domain photos from Wikimedia Commons); the RM 8 daily cost of
care. **Real:** both models, the ranking, the risk estimates and the queue order.

## Safeguards against bots and abuse
The demo moves no money; these are the live design's safeguards.

- **Totals come only from confirmed payments.** In production a sponsorship counts only after the payment
  provider's webhook confirms it, so a bot clicking buttons raises nothing. The provider's own fraud screening
  applies to card testing.
- **Only verified rescuers list pets.** Listings come from PetFinder.my or shelter accounts, not anonymous visitors,
  so fake pets cannot farm sponsorships.
- **Per-pet caps.** A pet's monthly goal (30 days of care) caps what it can raise, and further gifts go to the next
  pet in the queue (the demo enforces this), so gaming the ranking pays little.
- **Nothing to attack server-side.** The demo has no API, database or keys: inference runs on the visitor's
  device, so no paid endpoint can be abused for cost.

## Data science
All training and validation is in the public notebook. It runs end to end on a free Kaggle T4 in 26 minutes, and
each stage runs in its own process with a time limit and a fallback.

**Photo appeal (Pawpularity, 9,912 photos).** Features: DINOv2-base CLS plus mean patch token, averaged with the
mirror image, plus the 12 composition flags. Folds are stratified on the binned score, and the 76 near-duplicate
photos (cosine > 0.95) stay in one fold so they cannot leak.

| model (5 folds) | RMSE | Spearman | pairwise order accuracy |
|---|---|---|---|
| mean (baseline) | 20.59 | – | – |
| 12 flags, ridge | 20.60 | 0.00 | 0.48 |
| cheap pixel statistics + flags | 20.59 | 0.02 | 0.51 |
| DINOv2 + flags, ridge | 17.53 | 0.49 | 0.73 |
| **ridge + SVR blend** | **17.39 ± 0.22** | **0.50** | **0.735** |

*Pairwise order accuracy* is the product's metric. For two photos whose true scores differ by at least 10 points,
the model picks the better one 73.5% of the time, against 50% for chance. The human-labelled flags alone carry no
signal. **Error analysis:** predictions spread 10.6 points against the truth's 20.6. The model under-predicts
outstanding photos (bias −40 in the 81–100 band) and over-predicts weak ones (+20 in 1–20), hence a ranking, never
a score.

**Long-stay risk (Adoption Prediction, 14,993 profiles).** Folds are grouped by RescuerID, as the original test
set was split by rescuer, so a rescuer's habits cannot leak into validation. Class cut-offs come from the training
folds only.

| model (5 folds) | QWK | AUC: waits 100+ days | precision, top 20% risk |
|---|---|---|---|
| majority class | 0.000 | 0.500 | – |
| LightGBM: profile | 0.384 | 0.761 | 0.577 |
| + description (TF-IDF → SVD) | 0.378 | 0.764 | 0.585 |
| **+ photo (DINOv2 PCA + transferred appeal score)** | **0.432 ± 0.018** | **0.796** | **0.632** |
| deployable: 19 form fields + appeal score (what the site runs) | – | 0.789 | 0.618 |

The photo adds the most signal: the top-20% risk group is 63% long-stayers, against a base rate of 28%. The appeal
head, trained on Pawpularity, transfers to a different set of adoption photos. **Error analysis:** recall is
highest for "still waiting at 100 days" (0.56) and lowest for same-day adoptions (0.09; only 2.7% of pets). Cats are
a little harder than dogs (QWK 0.415 against 0.433), and profiles without photos are much harder (0.21), which is
one more reason to push rescuers to add photos.

**From notebook to browser, checked.** The deployable model uses only what a rescuer types plus the lead photo's
score, on the same folds, and it keeps almost all the signal (AUC 0.789 against 0.796). It is exported as JSON
trees, and a test checks that the JavaScript walk reproduces the notebook's LightGBM probabilities to within 1e-6.
A browser parity test runs the site's own code in headless Chromium against the notebook's pipeline. The 4-bit
DINOv2 file (60 MB) ranks photos the same way (Spearman 0.993; scores within 2.9 points). The 8-bit file broke
DINOv2's features (Spearman 0.27), so the site does not use it.

## Operating cost and margin (estimate)
All figures are **estimates**. Hosting costs come from the free plans as of December 2026. Sponsor behaviour is an
assumption, because neither dataset records donations.

| cost per 1,000 users | amount | why |
|---|---|---|
| hosting the site (1.7 MB per visit) | $0 | Cloudflare Workers static assets: requests are free and unlimited |
| photo model (60 MB, once per device) | $0 to the shelter | served by Hugging Face's CDN, then cached by the browser |
| inference | $0 | on the visitor's device: 1.4 s per photo on a laptop (measured) |
| servers, database, API keys | $0 | none |
| **total operating cost** | **$0** | |

A live deployment adds one variable cost: card processing on each real gift, assumed here at 3% + RM 1. Funds
raised per 1,000 visitors, with an average gift of RM 40 (five days of care):

| share of visitors who sponsor | raised | processing (est.) | to care | days of care |
|---|---|---|---|---|
| 0.5% | RM 200 | RM 11 | RM 189 | 24 |
| 2% | RM 800 | RM 44 | RM 756 | 94 |
| 5% | RM 2,000 | RM 110 | RM 1,890 | 236 |

With zero operating cost, only the processor takes a cut: about **94.5% of every ringgit reaches care** in the 2%
case. Costs do not grow with users, because each visitor brings their own compute.

## Limits
- Pawpularity is a noisy page-view score, and the adoption data covers 2018–2019 Malaysian listings. Both models
  need a drift check on new listings.
- The "what helps" suggestions are correlations, not causal effects. They should be A/B tested before anyone
  promises an outcome.
- Funds raised are assumptions. A pilot with one shelter would measure real sponsor conversion.
- The first visit downloads a 60 MB model. On a slow phone connection that is the main friction; a smaller
  distilled model is the next step.
