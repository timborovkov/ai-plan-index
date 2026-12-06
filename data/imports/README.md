# Updating benchmark coverage

The benchmark catalog and subscription allowance ledger are separate. A model's benchmark result does not establish plan access, a subscription quota, or equivalent reasoning controls in a provider's app.

1. Download the public [MyPriors snapshot](https://raw.githubusercontent.com/adamholter/priors/main/data/snapshots/latest.json.gz) to a local file.
2. Review new model identities against `priors-model-map.json`. IDs and source names must match exactly. Do not merge similarly named releases, default efforts, or fallback configurations.
3. Run a dry run: `bun run import:priors /tmp/latest.json.gz --report /tmp/priors-review.json`.
4. Inspect additions and skipped conflicts. The importer only fills missing score/cost pairs for AA Intelligence Index v5.0.2, FrontierCode-AA 2.0 and Terminal-Bench 4.1. It preserves existing pairs and Terminal leaderboard fallbacks. New scores never acquire costs from another run; missing costs stay null. Source changes require manual review.
5. Apply the reviewed input with a new report filename: `bun run import:priors /tmp/latest.json.gz --apply --report data/imports/priors-YYYY-MM-DD-coverage.json`. Use the snapshot date in the filename; do not overwrite earlier provenance reports.
6. Verify provider access independently. `modelAccess` in `plans.json` records included models, separately billed models, provider source, check date and limitations. Existing sampled model access remains available; `extraUsage` excludes separately billed models from included comparisons. Never transfer one model's allowance to another model.
7. Update `data/index.json`'s review date. Run `bun run test`. The coverage check produces `outputs/data-coverage-audit.json` for every listed plan, benchmark, model and effort, separating score coverage, API-cost coverage and subscription-cost coverage. Review this alongside the import report.

Rerunning the same snapshot adds nothing. Tests cover conflicting observations, model identity changes, benchmark versions, zero scores, missing costs, configured variants and preserved fallbacks. The import report retains source observations and input hashes. Imports are additive, not an unattended replacement of historical measurements.

See [the 6 December audit](coverage-audit-2026-12-06.md) for remaining provider-specific gaps.

`neon-allowance-audit-2026-12-06.json` retains the published Real API Pricing
quota/token summaries (Fei-Craft, MIT, pinned upstream commit) and the rejected
Benchleader conversions. It also records the conflicting TokenUsage display
values and the limit of their verification. Derived allowance corrections use
original API worth, not repriced normalized token totals.
