# Contributing

1. Work on a branch (`feat/`, `fix/`, `docs/`) and open a pull request; `main` takes no direct pushes.
2. Before a PR: `npm test` and `npm run smoke` (Playwright Chromium; install with `npx playwright install chromium`
   if you have no cached browser).
3. If you change `site/js/models.js` or the model files, run the browser parity check in `docs/PARITY.md`.
4. Never commit the ONNX model files, `.env*` files or any of the hackathon's data. The models in `site/data/` are
   exported by the Kaggle notebook. The Kaggle data stays with the team under the competition rules.
5. Deploy: `python3 scripts/deploy.py --dry-run`, then without `--dry-run` (needs `cf auth login`).
