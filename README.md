# FurGood

FurGood is a fundraising tool for pet shelters and rescuers, built for the **PetFinder.my - AI Fur Good** hackathon
on Kaggle. It does three things:

1. **Photo coach.** It ranks a pet's photos and says which one should lead the page. DINOv2-base runs in the
   browser via onnxruntime-web, and a ridge head trained on the 9,912 Pawpularity photos scores each photo. On
   held-out photos it scores RMSE 17.39 against 20.59 for the mean, with pairwise order accuracy 0.735.
2. **Long-stay risk.** From the listing form, it estimates the chance a pet is still waiting after 100 days, and
   shows which changes would lower it. This is LightGBM trained on 14,993 adoption profiles, with folds grouped by
   rescuer.
3. **Sponsor a wait.** The pets most likely to wait longest go first in a sponsorship queue, where supporters cover
   days of care. **In this demo, payments are simulated and the demo pets are fictional.**

Everything runs in the visitor's browser: no photo or listing is uploaded, and the site is static. Hosting costs
$0 on Cloudflare's free tier.

Not affiliated with or endorsed by PetFinder.my.

## Where the models come from
The Kaggle notebook *FurGood photo appeal and long-stay risk* trains and validates both models. Its code
(`furgood.py`) lives in Kaggle Scout's `starters/petfinder`. It exports `photo_appeal_head.json` and
`long_stay_form_model.json`, which this site loads from `site/data/`. The hackathon's data is not in this repo:
rule B4 keeps it within the team.

## Commands
- `npm test`: checks the in-browser maths against the Python exports (tree walk, photo head, token pooling).
- `npm run smoke`: headless page smoke test on a local server.
- `node scripts/serve.mjs 8787`: local preview.
- `python3 scripts/deploy.py`: builds the Cloudflare static-assets output and deploys it with the `cf` CLI.

## Licence
Apache-2.0, see `LICENSE`. The DINOv2 weights (Meta, Apache-2.0) are loaded from `onnx-community/dinov2-base` on
Hugging Face at run time.
