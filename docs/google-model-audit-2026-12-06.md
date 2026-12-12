# Google model coverage audit — 6 December 2026

Checked seven model families against each of the three paid Google AI plans in the catalog: 21 plan/model decisions. This follow-up audits missing access and allowance mappings, not just the 179 existing allowance records. It does not claim that community quota estimates are verified entitlements.

| Model | Paid Pro | Ultra 5× / 20× | Allowance treatment |
| --- | --- | --- | --- |
| Neon | Included | Included | Existing same-plan mixed High/Xhigh quota samples |
| Hydrogen | Included | Included | Explicit shared-Gemini-quota projection |
| Carbon | **Included; corrected** | Included | Explicit shared-Gemini-quota projection |
| Argon | Not currently listed | Not currently listed | Current model table says Enterprise-only; no consumer projection |
| 3.8 Flash | Not currently listed | Not currently listed | Current model table says Enterprise-only; p61 retained as historical |
| Opus 5.5 | Included in Antigravity | Included in Antigravity | Separate Claude quota; amount unknown. Catalogued, not compared as a Google-plan model |
| Sonnet 5.5 | Included in Antigravity | Included in Antigravity | Separate Claude quota; amount unknown. Catalogued, not compared as a Google-plan model |

Source: [current Antigravity model table](https://antigravity.google/docs/models/). Standard Pro trials have fewer models; eligible premium-device trials are an exception. These are coding-product entitlements, not the Gemini app model list. Orchestrator combines models and has no single-model result to map here. Comparison charts, Auto, value picks and the plan card’s model picker use Google-made Gemini models only. Claude access remains in the plan listing and this audit; it is not plotted as Google AI Pro/Ultra.

## What the shared-pool estimates mean

The [Antigravity plans page](https://antigravity.google/docs/plans/) documents the Gemini pool. Pool membership alone does not establish equal consumption per API dollar.

[Priors’ pinned debit assumptions](https://github.com/adamholter/priors/blob/9941d88fd8e8fb1afdaa9f189f33d35fa97c91b7/scripts/scrape/sources/subscription-overrides.ts) report five Hydrogen runs at 0.165–0.166% of the weekly pool per API dollar, versus three Flash runs at 0.167%. Carbon’s equal-dollar debit remains an assumption. Priors also describes Neon as sharing this debit basis. These published summaries are useful supporting evidence, not experiments reproduced by this project.

The new estimates reference the existing **same-plan Neon samples**, rather than copying rounded multipliers or scaling Pro to Ultra:

| Plan | Anchor | API-equivalent usage / four weeks |
| --- | --- | ---: |
| Pro | p60 | $341.96 |
| Ultra 5× | p62 | $2,131.51 |
| Ultra 20× | p63 | $7,006.90 |

Their original calculations and token records remain in the [Neon audit](../data/imports/neon-allowance-audit-2026-12-06.json). The Ultra 5× sample already includes 1.11% Hydrogen by API value, supporting pool membership but not an independent Hydrogen quota. Separate token-mix telemetry for Hydrogen and Carbon has no matching meter delta and cannot establish another allowance. Carbon measurements on Devin cannot price Google subscriptions.

Hydrogen and Carbon use these amounts only under the explicit assumption that an API dollar consumes the same quota across the shared models and reasoning levels. Scores and task costs still come from the exact benchmark model/level. All three model scenarios spend the **same** quota; they cannot be added together. No extra credit pool or confidence interval is invented. The six derived records stay outside the raw allowance ledger, retain anchor provenance, and cannot qualify for a value recommendation.

The [current Priors Carbon page](https://www.mypriors.com/models/gemini-4-carbon) explicitly labels its subscription values assumed. Its roughly 17× Pro and 35× Ultra 20× ratios agree with our anchors. Its Ultra 5× listing is about 17×, versus 21.3× from our reproducible same-plan sample. We retain that sample and record the disagreement; neither figure is a guaranteed entitlement.

Carbon's introductory API prices ended November 30 ([pricing record](https://github.com/Fei-Craft/real-api-pricing/blob/64d484145f187563cdf0ac34552e58aa63917538/data/research/gemini-4-carbon-api-pricing-2026-11-11.json)). This audit found no independent paired Carbon quota measurement after that change. The transfer therefore remains an assumption, not a newly verified quota.

“Include quota estimates” controls these projections on the performance chart. Disabling it requires matched allowance evidence; API-cost comparisons retain available scores and costs. Monthly API value presents one alternative usage scenario per plan, with the shared-quota assumption in its label and source details. Opus and Sonnet access does not justify assigning them the Gemini pool.

## Why Argon is different

The [13 October launch](https://antigravity.google/blog/gemini-4-argon-in-google-antigravity/) announced Pro/Ultra access. An [October community sample](https://github.com/Fei-Craft/real-api-pricing/blob/64d484145f187563cdf0ac34552e58aa63917538/data/research/gemini-argon-round1-2026-10-16.json) measured a separate Pro weekly pool. Priors’ November 23 notes subsequently described a pool merge. The current explicit model table instead lists Argon as Enterprise-only. We preserve that conflict and follow the current table; the sources do not establish the exact retirement date.

The old sample values 23 calls at $1.0645 of introductory API pricing, divided by 15.1% of a weekly pool and multiplied by four: **$28.20**. It is one third-party panel with inferred token/pool binding, not a current entitlement. Introductory rates ended November 30. Neither doubling its API valuation nor transferring it to Ultra would establish today's quota. Argon benchmark results remain available through other eligible plans, including OpenCode; they have not been deleted.

## Audit artifacts and validation

- [All 21 decisions and source links](../data/imports/google-model-audit-2026-12-06.json)
- [Three shared-pool rules](../data/shared-allowances.json), producing six derived scenarios
- `scripts/check-google-coverage.ts`: anchor validation, excluded models, exact-model benchmark costs, estimate toggle, source disclosures, one-pool accounting, and mobile interactions

This corrects the earlier suggestion that Argon was simply an omitted Google-plan mapping. Current sources do not support that claim.
