# Tim's AI Plan Index

A static comparison of coding subscriptions. The published figures and their citations live in [data](data/). The browser UI lives in [src](src/).

## Run locally

With Bun installed, run `bun run dev` and open the printed localhost address. Edit a JSON file and reload the page to rebuild. The dev server reports invalid records during the build. Use `PORT=3001 bun run dev` to choose another port.

## Update the index

| To update | Edit |
| --- | --- |
| Subscription fee, billing unit, catalog description, provider link | [plans.json](data/plans.json) |
| Cloud access, outside tools, overages and extras by plan | [plan-features.json](data/plan-features.json) |
| Monthly API-equivalent ranges, sample effort and allowance evidence | [allowances.json](data/allowances.json) |
| Direct and routed input, cache and output prices per million tokens | [model-rates.json](data/model-rates.json) |
| Model scores and API costs by model, effort and benchmark | [benchmarks](data/benchmarks/) |
| Separate credits and cloud execution terms | [credits.json](data/credits.json) and [cloud-agents.json](data/cloud-agents.json) |
| Methodology and shared source links | [methodology.json](data/methodology.json) and [sources.json](data/sources.json) |
| Review date, default plan selections and model page links | [index.json](data/index.json) |

For a plan price change, edit its `price` in `plans.json`. Current allowance and credit records inherit that fee. Allowance rows with an explicit price preserve a historical fee or a metered comparison budget. A plan name links its records across files. If you rename it, update those references too.

Allowance endpoints are monthly USD estimates under the row's cited assumptions. Keep the model, sample effort, basis, method, and source together. Revisit modeled endpoints if their underlying rates or quota terms change. Use `null` for missing measurements. The charts calculate value per dollar and turn estimates from these inputs. Benchmark scores in `coding.json` use a 0–100 scale; success fractions in `terminal-model-cards.json` use 0–1.

Ramp v2.1 rows aggregate the [native-agent CSV](https://labs.ramp.com/swebench/v2/data/v21/results.csv.gz) by model and harness. DeepSWE v1.1 rows use the [official leaderboard](https://deepswe.datacurve.ai/) fields `n_passed`, `n_attempted` and `mean_cost_usd`. Both datasets store pass counts and average API cost across attempts. Preserve dated model variants and reported effort when updating either file.

After reviewing a change, update `updated` in `data/index.json` and run `bun run check:data`. The date feeds the visible snapshot and page metadata.

## Build and verify

- `bun run build` generates the publishable website in `dist/` and the standalone file in `outputs/AI subscription value.html`. The website loads JSON, JS, CSS and fonts as separate assets. The standalone file works offline.
- `bun run preview` serves the last build. Publish the contents of `dist/` to a static host.
- `bun install --frozen-lockfile` installs the browser test dependency. With Chrome installed, `bun run test` builds and exercises both versions. Set `CHROME_CHANNEL=chromium` to use Playwright's Chromium after running `bunx playwright install chromium`.

The earlier research and spreadsheet scripts remain under `work/`. Weekly edits belong in `data/`. Only the files under `dist/` belong on the public website.
