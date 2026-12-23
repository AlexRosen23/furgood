# FurGood: lead with the right photo, sponsor the pets who wait longest

**Live demo:** LIVE_URL · **Video:** VIDEO_URL · **Notebook:** NOTEBOOK_URL · **Code (Apache-2.0):** CODE_URL

## The problem
Shelters pay for every day a pet waits. In PetFinder.my's adoption data, 28% of listed pets were still waiting
after 100 days. Those long waits cost a shelter the most in food, vaccines and space. Two things move the odds:
the photo that leads the listing, and money to cover care while a pet waits. FurGood puts both in one tool that
any rescuer can use from a phone at no cost.

## What FurGood does
1. **Photo coach.** A rescuer adds two to eight photos of a pet. FurGood ranks them and marks the lead photo.
   It deliberately shows a ranking and never a score: the model is good at ordering photos and poor at predicting
   absolute appeal, and the error analysis below shows why.
2. **Long-stay risk.** The rescuer fills in the usual listing fields, and the lead photo's appeal score is added
   automatically. FurGood estimates the chance the pet is still waiting after 100 days and lists the changes that
   would lower it most, such as more photos, a longer description, sterilising or vaccinating first.
3. **Sponsor a wait.** Pets with the highest risk go to the top of a sponsorship queue. Supporters cover days of
   care (RM 8 a day in the demo). Totals show money raised and days of care covered. **Payments in the demo are
   simulated**, and the demo pets are fictional.

**Privacy and cost come from the design.** Both models run in the visitor's browser. DINOv2 runs via
onnxruntime-web and the LightGBM trees are walked in JavaScript, so no photo or listing is ever uploaded, and the
site is plain static files.

## Data science
All training and validation happens in the public notebook (NOTEBOOK_URL). It runs on a free Kaggle T4 in about
40 minutes, and every stage has a time limit and a fallback.

**Photo appeal (Pawpularity, 9,912 photos).** Features are DINOv2-base (CLS token plus mean patch token, averaged
with the mirror image) concatenated with the 12 composition flags. Folds are stratified on the binned score, and
near-duplicate photos (cosine > 0.95, 76 photos) are kept in the same fold so a duplicate cannot leak.

| model (5 folds) | RMSE | Spearman | pairwise order accuracy |
|---|---|---|---|
| mean (baseline) | 20.59 | – | – |
| 12 flags, ridge | 20.60 | 0.00 | 0.48 |
| cheap pixel statistics + flags | 20.59 | 0.02 | 0.51 |
| DINOv2 + flags, ridge | 17.53 | 0.49 | 0.73 |
| **ridge + SVR blend** | **17.39 ± 0.22** | **0.50** | **0.735** |

*Pairwise order accuracy* is the metric that matters for the product. Take two photos whose true scores differ by
at least 10 points: the model picks the better one 73.5% of the time, against 50% for chance. The 12 human-labelled
flags alone carry no signal at all. **Error analysis:** predictions spread 10.6 points against the truth's 20.6.
The model under-predicts outstanding photos (bias −40 in the 81–100 band) and over-predicts weak ones (+20 in
1–20). That is why the product only ranks photos and never quotes a score.

**Long-stay risk (Adoption Prediction, 14,993 profiles).** Folds are grouped by RescuerID, as the original
competition split its test set by rescuer, so a rescuer's writing style cannot leak from training into
validation. Class cut-offs come from the training folds' class shares, never the validation labels.

| model (5 folds) | QWK | AUC: waits 100+ days | precision in the top 20% risk |
|---|---|---|---|
| majority class | 0.000 | 0.500 | – |
| LightGBM: profile | 0.384 | 0.761 | 0.577 |
| LightGBM: + description (TF-IDF → SVD) | 0.378 | 0.764 | 0.585 |
| **LightGBM: + photo (DINOv2 PCA + transferred appeal score)** | **0.432 ± 0.018** | **0.796** | **0.632** |
| deployable: 19 form fields + appeal score (what the site runs) | – | 0.789 | 0.618 |

The photo adds the most signal: QWK rises from 0.384 to 0.432, and the top-20% risk group is 63% long-stayers
against a base rate of 28%. The appeal model transfers between the two datasets: a head trained on Pawpularity
helps predict adoption speed on a different set of photos. **Error analysis:** recall is highest for "still
waiting at 100 days" (0.56) and lowest for same-day adoptions (0.09, only 2.7% of pets). Cats are slightly harder
than dogs (QWK 0.415 against 0.433), and profiles without photos are much harder (0.21). That gap is one more reason
to push rescuers to add photos.

The **deployable model** is the one the site runs, and it keeps almost all the signal (AUC 0.789 against 0.796). It uses only what a rescuer types into a form, plus the lead
photo's appeal score, and it is cross-validated on the same rescuer-grouped folds. It is exported as JSON trees,
and a test checks that the JavaScript tree walk reproduces LightGBM's probabilities to within 1e-6.

## Impact and viability
- **Who uses it:** a rescuer listing a pet, a shelter deciding which pets to feature in a sponsorship drive, and a
  supporter who wants their money to cover the pets that need it most.
- **How it raises money:** sponsorship goes first to the pets whose care costs the most, the 100+ day waits. Each
  ringgit is shown as days of care covered, which is concrete and easy to share. The photo coach also raises the
  odds of adoption, and every adoption ends a care cost.
- **How a shelter adopts it:** it is a static site, so a shelter can host its own copy or embed the queue on its
  page. A real payment provider would replace the simulated button, and that is the only server-side piece needed.

## Operating cost and margin (estimate)
All figures are **estimates**. Hosting costs are from the free plans as of December 2026. Sponsor behaviour
is an assumption, because neither dataset records donations.

| cost per 1,000 users | amount | why |
|---|---|---|
| hosting the site (1.7 MB per visit) | $0 | Cloudflare Workers static assets: asset requests are free and unlimited |
| photo model (60 MB, once per device, then cached) | $0 to the shelter | served by Hugging Face's CDN; about 60 GB per 1,000 first visits |
| inference | $0 | runs on the visitor's device: 1.4 s per photo on a laptop (measured), slower on phones |
| servers, database, API keys | $0 | none; the demo keeps sponsorships in the browser |
| **total operating cost** | **$0** | |

A live deployment adds one variable cost: card processing on each real gift. For the estimate below that is
assumed at 3% + RM 1 per sponsorship. Funds raised per 1,000 visitors, with an average gift of RM 40 (five days of
care at RM 8 a day):

| share of visitors who sponsor | raised | processing (est.) | to care | days of care |
|---|---|---|---|---|
| 0.5% | RM 200 | RM 11 | RM 189 | 24 |
| 2% | RM 800 | RM 44 | RM 756 | 94 |
| 5% | RM 2,000 | RM 110 | RM 1,890 | 236 |

Because operating cost is zero, the margin is set by the processor alone: about **94.5% of every ringgit reaches
care** at the 2% case. Costs do not grow with users, because each visitor brings their own compute.

## Limits
- Pawpularity is a noisy page-view score from 2021, and the adoption data covers 2018–2019 Malaysian listings.
  Both models need checking for drift on new listings.
- The "what helps" suggestions are correlations in historical data, not causal effects. They should be tested with
  A/B tests before anyone promises an outcome.
- Neither dataset records donations. The funds-raised figures are assumptions, labelled as estimates. A pilot
  with one shelter would measure the real sponsor conversion.
- The browser downloads the 60 MB image model once. On a slow phone connection that is the main friction, and a
  smaller distilled model is the next step.
