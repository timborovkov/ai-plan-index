# Tim's AI Plan Index

A static comparison of coding subscriptions. The published figures and their citations live in [data](data/). The browser UI lives in [src](src/).

Benchmark updates follow the [repeatable MyPriors import workflow](data/imports/README.md). The [6 December coverage audit](data/imports/coverage-audit-2026-12-06.md) distinguishes missing scores, API task costs and subscription allowances. Run `bun run test` to regenerate the per-plan coverage report in `outputs/data-coverage-audit.json`.

Subscription evidence follows the [allowance audit](docs/allowance-audit-2026-12-06.md). `data/allowance-reviews.json` records sample and review dates separately, source tier, token mix, conversion and uncertainty. `bun run audit:allowances` lists every ledger record's unresolved evidence. Source-reported uncertainty propagates into runtime ranges; unquantified errors never receive invented bounds. Weak estimates remain visible, but subscription value picks require documented evidence for all near-top contenders.

## Run locally

Install the locked dependencies with `bun install --frozen-lockfile`. Run `bun run dev` and open the printed localhost address. Edit a JSON file and reload the page to rebuild. The dev server reports invalid records during the build. Use `PORT=3001 bun run dev` to choose another port.

The home page (`/`, also `/decide/`) answers the budget question first; see [Budget answer](#budget-answer). Each other section has a static directory route, such as `/compare/`, `/plans/` or `/models/`. Plans shares a monthly budget filter between the subscription catalog and workload rankings (`/plans/?view=workloads`). Existing `/budget/` links open the rankings. Copy the address bar to share the selected plans, chart settings, filters, table sorts and workload inputs. Historical hash links still open the corresponding view.


The comparison starts with the benchmark having the most plottable model/effort combinations for the initial plans and axis (currently FrontierCode-AA 2.0 for subscription cost and monthly turns), showing coding score versus estimated subscription cost per benchmark attempt, using a logarithmic cost axis. Cost is the monthly fee divided by estimated attempts (usable API-equivalent allowance divided by the measured API cost per attempt). Score and API cost must match the model and reasoning effort. Scores and API costs always require the same model and effort. With “Include quota estimates” enabled, a same-model allowance sample may be extrapolated to another effort; it is labeled as a cross-effort estimate with the original level, source, method and caveat. Disable this in usage assumptions for strict allowance matching. Unknown allowances, incompatible rate bases, unrelated models, and stale historical samples (except the explicitly retained Sol test) are never transferred. Documented shared-model pools have separate opt-out projections in `data/shared-allowances.json`: the same-plan sample anchors the amount, while equal API-dollar quota debit remains an explicit assumption. These alternatives do not add extra quota and cannot earn value recommendations. The [Google model audit](docs/google-model-audit-2026-12-06.md) records all access decisions, source conflicts and missing measurements. Explicit subscription-value projections separately assume the source token mix and billing behavior transfer to the benchmark run. It is not cost per successful completion. Free plans, missing costs and unbounded cost ranges are not plotted; each selected plan exposes its calculation and sources. Allowance use and chart selection are saved in shared links. The trade-off frontier compares only plotted plans using unrounded cost endpoints and reported scores. Definite alternatives must remain no more expensive across the full ranges and have a strict cost or score advantage. Overlapping ranges remain uncertain, exact ties are retained, and the dotted line joins only strong trade-offs. These ranges are not statistical confidence intervals.

In Coding performance, a ranked plan list sits to the left of the chart on desktop and below it on mobile. Selecting a row opens its model and level controls, highlights the chart point and updates the shared detail section. Rank by benchmark score, the chart measure or monthly fee; unavailable values stay last. Auto selects the model with the strongest indexed coding result, breaking score ties by its High-effort result. It then prefers High effort when measured, otherwise the first available setting in the documented effort preference order. This choice is independent of cost evidence, the axis and the benchmark; missing quota data never downgrades the model or effort. Effort labels are provider-specific, not equal compute budgets. Selecting a model resets effort to Auto; selecting an effort pins the currently displayed model. Explicit choices persist across benchmark changes and shared URLs (`runs`). Benchmark options say what each benchmark measures and show coverage only when it is partial; a benchmark with nothing to plot for the current plans and axis is left out of the menu unless it is the one selected. Model and effort options identify missing evidence. When no subscription estimate can be plotted, the page shows available scores and measured API costs, with explicit actions to switch to API cost or a benchmark with better subscription coverage. Those actions preserve model choices and never infer missing allowances. Model options cover indexed plan access, not an exhaustive provider catalog. These controls apply to Coding performance; Included usage retains its own automatic estimates.

## Update the index

| To update | Edit |
| --- | --- |
| Subscription fee, billing unit, catalog description, provider link | [plans.json](data/plans.json) |
| Cloud access, outside tools, overages and extras by plan | [plan-features.json](data/plan-features.json) |
| Model-specific subscription/API value ratios and their transfer assumptions | [subscription-estimates.json](data/subscription-estimates.json) |
| Monthly API-equivalent ranges, sample effort and allowance evidence | [allowances.json](data/allowances.json) |
| Direct and routed input, cache and output prices per million tokens | [model-rates.json](data/model-rates.json) |
| Model scores and API costs by model, effort and benchmark | [benchmarks](data/benchmarks/) |
| Separate credits and cloud execution terms | [credits.json](data/credits.json) and [cloud-agents.json](data/cloud-agents.json) |
| Methodology and shared source links | [methodology.json](data/methodology.json) and [sources.json](data/sources.json) |
| Review date, default plan selections and model page links | [index.json](data/index.json) |

For a plan price change, edit its `price` in `plans.json`. Current allowance and credit records inherit that fee. Allowance rows with an explicit price preserve a historical fee or a metered comparison budget. A plan name links its records across files. If you rename it, update those references too.

The build publishes paid subscriptions with a known monthly fee and a current, sourced included-usage record. An unknown absolute allowance does not exclude a plan. Metered budgets and app-credit top-up prices do not qualify. Only compatible, positive allowance estimates support subscription task costs.

Allowance endpoints are monthly USD estimates under the row's cited assumptions. Keep the model, sample effort, basis, method, and source together. Revisit modeled endpoints if their underlying rates or quota terms change. Use `null` for missing measurements. The charts use these inputs to estimate monthly API value and coding turns. Benchmark scores in `coding.json` use a 0–100 scale; success fractions in `terminal-model-cards.json` use 0–1.

Ramp v2.1 rows aggregate the [native-agent CSV](https://labs.ramp.com/swebench/v2/data/v21/results.csv.gz) by model and harness. DeepSWE v1.1 rows use the [official leaderboard](https://deepswe.datacurve.ai/) fields `n_passed`, `n_attempted` and `mean_cost_usd`. Supplemental DeepSWE rows cite the publisher and record its reported percentage at the named effort. Missing cost stays null. Preserve dated model variants and reported effort when updating either file.

After reviewing a change, update `updated` in `data/index.json` and run `bun run check:data`. The date feeds the visible snapshot and page metadata.

## Build and verify

- `bun run build` generates the publishable website in `dist/` and the standalone file in `outputs/AI subscription value.html`. The website loads JSON, JS, CSS and fonts as separate assets. The standalone file works offline.
- `bun run preview` serves the last build locally (optional `--public` / `bun run preview:public` binds `0.0.0.0`). Production on Railway is a static Website: `bun run build` writes `dist/` including `_redirects` (308 `/budget` → `/plans/?view=workloads`, trailing-slash routes). Root `vercel.json` sets `trailingSlash` and the same budget redirects for Railway’s static CDN. Do not set a start command — that would run a container. Canonical links, social images, the sitemap and llms.txt default to https://plans.timb.dev/. Set `SITE_URL` at build time to publish under another base URL. Each route includes a sourced reading view for visitors without JavaScript.
- Section titles and social descriptions live in [routes.json](src/routes.json). Run `bun scripts/social-cards.ts` with Chrome installed to regenerate the 1200 × 630 PNGs after editing the card copy or design. Shared links use the card for their section.
- With Chrome installed, `bun test` builds and exercises both versions. Set `CHROME_PATH=/path/to/chromium` to use an existing browser, or `CHROME_CHANNEL=chromium` to use Playwright's Chromium after running `bunx playwright install chromium`.

- `bun lint` runs Biome lint, `bun typecheck` checks strict TypeScript, and `bun format` applies Biome formatting. `bun format:check` checks formatting.
- `bun run react-doctor` runs a full local scan and fails on warnings. `bun run react-doctor:score` requests the official score from React Doctor’s API.
- `bun run check` runs lint, type checking, formatting verification, data validation, React Doctor, the build, and browser tests.

For managed browsers that block local file URLs, `STANDALONE_HTTP=1` runs the same standalone assertions by serving the self-contained HTML through Playwright interception with the browser offline. This verifies operation without network access; it does not verify `file://` navigation.

The production hostname uses the existing timb.dev GA4 stream. Usage analytics and analytics cookies are enabled automatically, without a footer preference control. Advertising storage, Google signals and ad personalization remain disabled. In Analytics, filter by hostname `plans.timb.dev` to isolate index traffic. Submit `https://plans.timb.dev/sitemap.xml` in Search Console when connecting a new property.

The earlier research and spreadsheet scripts remain under `work/`. Weekly edits belong in `data/`. Only the files under `dist/` belong on the public website.

### Coding composite snapshot

`data/benchmarks/coding-agent-index.json` contains 58 published model/effort/agent configurations (27 model names), checked 5 December 2026. Each record cites its official AA comparison table. Those tables round scores to whole points and API costs to cents; preserve that precision and do not recompute the published index from rounded components. This is partial coverage, not the entire AA leaderboard. Direct HTML extraction was unavailable; the public rendered comparison tables supplied this snapshot.

The frontend chooses an explicit reference agent for each model family, retaining fallback settings. Other recorded agents are kept in the downloadable data, rather than silently choosing whichever achieved the best score. A run in a third-party agent does not establish subscription access to that model. Muse Wonder/Ember 1.0 map to AA’s initial-release names; dated DeepSeek variants and other releases are kept separate. SWE-Atlas scores are available independently, but its individual task costs are not imported.

Plan catalog eligibility no longer requires a quantified allowance. MiniMax, higher Kimi tiers and other sourced subscriptions with unknown caps remain visible. Missing task costs and allowances never become zero, and available scores remain readable alongside their missing-cost explanation.

Models with known scores and unknown subscription costs remain selectable in a separate panel beside the cost plot (above it on mobile). They have no invented x-coordinate and do not enter the cost frontier. Selected-plan links also work for these score-only entries.

`subscription-estimates.json` contains dated, model- and plan-specific Priors value ratios for coding comparisons. The loader validates the quoted monthly fee against the catalog so a price change requires a fresh review. It derives separate comparison projections (`monthly fee × ratio`), preserving the measured allowance ledger and Included usage behavior. The selected run supplies the actual effort-specific API cost; subscription cost is `API cost / ratio / usage fraction`. These estimates assume comparable token mix, caching and billing across workloads and efforts. They are not fixed dollar grants or measured per-effort quotas. Keep the rounded source ratios, source date, sample, token mix and limitations; never borrow a different model’s or plan’s ratio.

### Budget answer

The home page asks for a monthly budget and a priority, then names one plan, model and reasoning level. `src/decide.ts` flattens every model and level each plan offers, scores it on the selected capability measure and prices one benchmark task as the monthly fee divided by estimated monthly attempts, exactly as Compare does. Per-seat team plans are excluded.

The pick follows one disclosed rule. Take the best score any plan within budget can reach. The priority sets a floor relative to it: 90% for Balanced, 99% for Most capable and 80% for Most work. Among configurations at or above the floor, the one with the most estimated work per month wins, judged at the conservative end of its range. A cross-benchmark guard passes over any configuration that scores below 70% of the best affordable score on another coding benchmark (FrontierCode, AA Coding Agent Index, Terminal-Bench) where it has a score, so a single-benchmark outlier cannot win; if the guard leaves nothing, the floor alone decides. A configuration without a quota estimate is listed but can only be named when nothing within budget has one. The default capability measure is “Overall”, so a visitor does not have to choose a benchmark. It takes each FrontierCode, Terminal-Bench and AA Intelligence Index score as a share of the best indexed score on that benchmark and averages the shares, out of 100; a configuration needs at least two of the three. Its work per month and cost per task are the geometric mean across the same benchmarks, and are only stated when every one of them has a usage estimate. It is this index's own blend, not a published score; the single benchmarks stay selectable.

Each other row in “Every plan within budget” shows the best-value run on that plan: the same rule, with the floor measured against the best score that plan itself offers, so a row is not pushed to its most expensive reasoning level by a stronger model on another plan. An open row lists every model and level the plan offers with its score, work per month and cost per task, marks the best-value one, and lets the visitor switch the row to any of them (`shown` in shared URLs).

This is a different heuristic from Compare's “Value pick”, which only speaks when one plan is clearly ahead; the home page always answers and states its reason, the score given up and the work gained against the alternatives.

Terminal-Bench scores on this page count only runs in the shared mini-swe-agent harness, so a vendor's own agent cannot decide the ranking.

“Would open-weight models save money?” compares four ways to spend the same budget: the picked subscription, the same model at API prices, the best open-weight subscription within budget and the best open-weight model at API prices. Open or proprietary status comes from `data/open-weights.json`, where every record carries a licence, a source and a check date; a model missing from that file is never labelled. The verdict sentence is computed from the rendered numbers, not written by hand.

`scripts/check-decide.ts` recomputes the rule for the overall blend and four benchmarks, four budgets and three priorities at 320, 390, 768 and 1440 pixels, and checks shared URL state (`budget`, `priority`, `by`, `order`, `kind`, `shown`), row details, per-plan best value and model switching, the hand-off to Compare and the option menus. It is part of `bun test`.

### Plan value explorer

The comparison uses a result-first two-column workspace and a compact ranked list. One plan editor is open at a time. Models and reasoning levels remain explicit on chart labels and mobile keys. Keyboard activation works like point selection, and model changes retain focus even when the list reorders.

“All reasoning levels” is on by default and adds sourced alternate runs for the same selected models on the subscription-cost chart. Thin lines join levels within each plan; small points can be selected to pin that level. Their coordinates use the same score, cost, allowance and evidence rules as the primary comparison. Axis bounds include the alternates, but frontier claims still compare only the selected runs. Missing costs never receive invented coordinates. The toggle (`showLevels`) and ranking (`rank`) join model choices in shared URLs.

The selected plan's costs, source calculation, index components and subscription features appear below the workspace. The existing detailed feature comparison and Included usage view remain available. `scripts/check-explorer.ts` checks ranking, a single active editor, keyboard selection, changing levels through the chart, URL persistence and unavailable states at 320, 390, 768 and 1440 pixels. It is part of `bun test`.

The comparison supports linear or logarithmic axes. Auto uses a log scale when positive plotted values span at least 8×; subscription cost always uses log. Every score comparison favors the top right: cost per task, API cost, and monthly fee decrease from left to right; usage and value increase. This direction applies to linear and logarithmic scales, point ranges, and effort curves. Each scale is labeled. Pinned points have persistent labels and comparison readouts.

Missing Claude and Google benchmark fields imported from the public MyPriors snapshot dated 2026-12-03 are recorded, with original observations and snapshot hash, in [the coverage import](data/imports/priors-2026-12-03-coverage.json). Existing measurements are preserved. Max and Max + fallback remain separate configurations.

“Value pick” highlights a configuration only among currently plotted results within 3 score points of the best plotted score. It requires at least 10% better value per dollar than every competing qualifying plan, using the candidate’s least favorable range endpoint and competitors’ most favorable endpoints. Monthly usage is normalized by fee; per-dollar and task-cost axes already include price. Ties, overlapping ranges, a lone qualifying plan, unknown values and the fee-only view do not produce a pick. This disclosed heuristic is not an overall model ranking or a claim that one plan wins every benchmark.

The identity borrows from the shelf label that shows a unit price: cool paper, navy ink, and one tag yellow (`--tag`) reserved for the answer the page is giving. Do not use the yellow for decoration.

Typography uses the shared roles in `src/styles.css`: Bricolage Grotesque (`--headline`, `src/fonts/display.woff2`) for page and section headings; Geist (`--ui`) for controls, prose and data, with tabular digits for numeric comparisons. Regular (400), medium (500) and emphasis (600) are the only UI weights. Page titles and section headings use shared responsive sizes; chart annotations start at 12px, and main mobile form controls retain 16px. Update these roles instead of adding page-specific font overrides.

Form fields use `.control`; prefixed inputs use `.field-shell` around a native input. Both share the field tokens: 44px height, 12px horizontal padding, 6px corners, theme-aware borders and a visible keyboard focus ring. `.field` supplies a 13px label with a 6px gap. Field text is 14px on desktop and 16px on mobile. A `select.control` stays a native element for forms, labels and assistive technology, but on devices with a fine pointer `src/select.ts` replaces its popup with one shared listbox (`#selectMenu`) that supports arrow keys, Home/End, type-ahead and Escape. Touch devices keep the platform picker. Option text of the form “Label · detail” renders the detail as a second line; checkboxes keep native semantics and 44px label targets. Component CSS should set field placement and width, not override their appearance.

Selecting exactly two chart points shows B compared with A in selection order: the absolute score difference (index points or percentage points) and cost ratio B/A, using unrounded data. API-cost and monthly-fee views compare those costs; other views compare estimated subscription cost per task when available. Ratio endpoints divide B’s low by A’s high and B’s high by A’s low; missing or zero denominators remain unavailable. More than two selections retain their readouts without choosing an arbitrary pair.

The [additional coverage import](data/imports/priors-2026-12-03-additional-coverage.json) adds 41 source observations from the same verified MyPriors snapshot: 29 Terminal-Bench model/effort results and 12 FrontierCode / Intelligence Index observations. Existing scores, costs and leaderboard fallbacks are preserved; new score/cost pairs stay together. These are benchmark measurements, not new subscription allowance estimates.
