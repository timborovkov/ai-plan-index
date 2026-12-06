# Subscription allowance audit — 6 December 2026

**Follow-up completed:** see the [individual source audit of all 179 records and both projections](all-allowance-audit-2026-12-06.md). The sections below preserve the earlier investigation and its subsequent corrections. A completed source audit does not automatically establish recommendation eligibility.

The initial automated audit covered all **179 allowance ledger records**, with detailed provenance reviews for **29 records and two ratio projections**, prioritizing the main comparison plans. At that stage, the other 150 records had not been rechecked. Run `bun run audit:allowances` for the recommendation-evidence report in `outputs/allowance-audit.json`; the follow-up source audit has its own linked manifest.

## Corrections

**Fable 5.2 on Ultra:** the old 27× ratio priced consumption of a shared weekly pool. The source separately supplies a Fable-only ratio of 0.07344231914893616 of API cost, equivalent to about **13.6× API value**. Because Fable can consume only half the weekly pool, a comparison allocating the entire subscription fee to Fable must use that reading. The runtime allowance changes from $5,400 to $2,720 and per-task estimates rise by roughly 99%. This is an estimate with the other half of the pool unused, not a claim about a mixed-model workflow. Mixed-model fallback runs no longer inherit this Fable-only allowance.

The source observations and input hash are retained in [the audit source record](../data/imports/allowance-audit-source-2026-12-06.json). [Claude's current plan terms](https://claude.com/pricing) confirm the half-week cap. The archived [Priors snapshot](https://github.com/adamholter/priors/blob/main/data/snapshots/2026-12-04.json.gz) distinguishes the shared and own readings. We retained the source's rounded ratio and did not manufacture an error bound.

**OpenAI quota probes:** the source reports approximate 5% measurement uncertainty. Runtime ranges now propagate that bound for `sol`, `p12`, `p13`, and `p14`; their nominal ledger values remain intact. For example, Pro 200 / Sol changes from a single $3,880 allowance estimate to $3,686–$4,074. Cost-per-task endpoints invert those allowance endpoints, and two-point comparisons retain the resulting ratio range. The bound does not cover additional workload or tier-scaling error. `sol` is now labeled modeled because it scales a Pro 100 sample to Pro 200.

**TokenUsage tier descriptions:** its [method](https://tokenusage.dev/method) establishes that Opus Max/Ultra values scale Pro samples, and lower Google tiers scale Ultra 20×. They are not independent samples on each tier. The audit records those dependencies. The Google probe uses a very small weekly-meter fraction; no numeric error bar is invented. The API endpoint was inaccessible during this review, so exact raw token breakdowns and missing sample dates remain unresolved.

**Source and sample dates:** the current [Astra page](https://www.mypriors.com/models/gpt-6.2-astra) gives a 28 November–4 December T3 token-mix window. This is distinct from the 27 November quota sample. Refreshing the mix or checking a page does not make the underlying quota sample new.

## Recommendation policy

The numeric value heuristic is unchanged: a result within three score points of the best must have at least a 10% conservative value advantage. Subscription value picks now additionally require documented evidence for every near-top contender. We do not remove a poorly evidenced competitor and then recommend the remaining plan.

Blocking conditions include missing review/sample dates or token mix, unquantified uncertainty, incompatible pricing, historical samples, tier scaling and cross-effort/workload transfers. Published fixed-dollar allowances do not require a token-mix sample, but still require checked rate compatibility. Reviews older than 30 days and samples older than 60 days require rechecking; these are editorial thresholds evaluated as of the dataset date, not scientific expiry dates. Four ledger records currently qualify on their own: the direct Pro 100 Sol probe and the three Copilot balances. A record's eligibility does not guarantee a recommendation: benchmark coverage, competitors and the numerical rule still apply.

The [Copilot allowance](https://docs.github.com/en/copilot/concepts/billing-and-usage/individuals/billing) and [model rates](https://docs.github.com/en/copilot/reference/copilot-billing/models-and-pricing) were checked. Flex balances are variable and shared. The scenario uses standard context and excludes Fusion/automatic-selection discounts.

Weakly evidenced estimates stay visible and selectable. If they determine an apparent lead, the UI explains why there is no value pick. API-cost comparisons do not require subscription evidence. Each selected subscription point exposes dates, measured tier, effort, token mix, conversion and unresolved assumptions.

## Remaining work, in order

1. Retain raw quota-meter and token records for the active Claude/Google estimates; distinguish requested effort from demonstrated billing behavior. The current [BenchLeader table](https://www.benchleader.com/coding-plans) confirms nominal values and its assumed mix, but an effort label is not proof of a quota experiment at that effort.
2. Resolve disagreement between independent samples without averaging incompatible token mixes or treating the spread as a confidence interval. For Google, $10,000 Medium and $4,183 Xhigh are different scenarios, not endpoints from one experiment.
3. Validate Sonnet, Haiku and Google Hydrogen/Carbon samples. TokenUsage now lists estimates, but exact effort, sample dates and raw records are needed before assigning new benchmark-task coordinates. Haiku's lower-bound figure must not become an exact allowance.
4. Review the remaining published fixed-credit plans and then the legacy/provider-specific quota samples. Record rate tables, billing surface, reset windows and promotional conditions before making them recommendation-eligible.

## Shared-pool usage view

The monthly API-value view now distinguishes Fable-only allocation from a mixed workflow. At full scenario use, the mixed Ultra bar allocates 50% of the shared weekly quota to Fable and the remaining 50% to Opus. Using the same archived account sample ($705/week for the Fable half, $3,421/week for a full Opus pool) and an explicit four-week month gives $2,820 + $6,842 = $9,662 of estimated API-equivalent usage. These are unequal API-dollar contributions despite equal quota shares. At 50% scenario use both components halve; this does not describe using the whole plan.

This mixed scenario uses the raw weekly observations; the separate $2,720 Fable-only scenario retains the rounded 13.6× ratio projection. Neither is a guaranteed entitlement. We do not add independent full-plan estimates, include separate Platform credits, or assign the mixed workflow a single-model benchmark score. The Fable cap and Pro's paid-credit restriction are visible in the comparison matrix and plans catalog.

## Terminal chart verification and presentation

The default premium comparison contained 37 plotted configurations. Checking the archived 4 December Priors snapshot found 32 matching reported score/API-cost pairs and five GPT-6 Astra results from the separate Codex leaderboard. The chart now uses available mini-swe-agent results for those five efforts, while preserving the Codex leaderboard records. See [the retained source observations](../data/imports/terminal-chart-audit-2026-12-06.json).

GPT-6.1 Sol Low's reported score is 30.8081% and API cost is $0.382942 per attempt. Its approximately $0.01868 subscription cost is derived as $200 × $0.382942 / $4,100. That $4,100 allowance extrapolates a Medium-effort Plus sample to Pro 200; reusing it at Low adds another assumption. It is not a direct measurement of Low-effort Pro usage. The chart now labels subscription prices as approximate and names this transfer on hover/selection. Removing a selection clears its inspection state. Cost-overlap rings and frontier decorations no longer look like endorsements.


### Neon reasoning curve: incompatible allowance samples

The Terminal-Bench monthly-resolution curve combined Neon Medium's TokenUsage
$10,000 API-equivalent monthly allowance with Benchleader's $4,183 Xhigh
allowance, reused at Low and High. That made a change of quota methodology look
like an effect of reasoning effort. The resulting estimates are roughly 868,
1,883, 541 and 407 resolved tasks/month (Low through Xhigh), calculated as
allowance × pass fraction ÷ reported API cost per attempt. They are not measured
monthly task counts.

The chart now connects only adjacent plotted levels sharing the same source,
allowance record, allowance amount and testing setup. It does not bridge over a
level with a different estimate. Transferred allowances have dashed connectors;
selected points expose their allowance amount and source. All four original
Neon observations remain available, and API-cost mode retains the full curve.
No benchmark observations or allowance values were changed to smooth the shape.

### Follow-up: correct the Neon allowance data, not just its connectors

The source investigation supersedes the preceding connector-only explanation.
Benchleader's $4,183 is reproducible but uses the wrong workload conversion:
14,155 million normalized tokens × $0.2955/M (97% cached) = $4,182.8025.
Real API Pricing generated those tokens with the Gemini 90%-cache mixture,
$0.495/M. Multiplying by that original blend instead gives $7,006.725; the
small rounding difference disappears when starting with the recorded API worth.

The adopted calculation now uses the published original token/meter summaries:

| Plan | Recorded API worth | Weekly quota consumed | Four-week API value |
| --- | ---: | ---: | ---: |
| Google AI Pro | $31.631193 | 37% | $341.96 |
| Google AI Ultra 5× | $191.835760 | 36% | $2,131.51 |
| Google AI Ultra 20× | $683.172576 | 39% | $7,006.90 |

Formula: recorded API worth ÷ quota fraction × 4. No token-mixture conversion
is needed. Ultra 20× contains 6,941 calls across five quota readings; the raw
reported counts (103,568,240 fresh-input, 1,535,286,038 cached-input and 9,478,330
output) reproduce the recorded worth at $3/$0.15/$15 per million. All three
samples mix High and Xhigh. The former `sampleEffort: Xhigh` label was wrong.
The 5× sample includes 1.11% Hydrogen worth in the same quota pool.

The published summaries and source links are retained in
`data/imports/neon-allowance-audit-2026-12-06.json`, pinned to upstream commit
`64d484145f187563cdf0ac34552e58aa63917538` (Real API Pricing, MIT).
The upstream private transcripts and screenshots were not independently replayed.
Single-account and workload uncertainty remain unquantified; the meter-rounding
interval is not treated as a full confidence interval or a best-value endorsement.

TokenUsage's live homepage and method page were rechecked on 6 December. Its
$10,000/$2,600/$520 display figures remain intact as alternative evidence. Its
method uses three ten-turn coding sessions, meter-calibrated token charges and
365.25/12/7 weeks/month. The exact API result was inaccessible during this review.
The longer month explains about 8.7% of the difference, not the entire residual.
We cannot claim that the two samples measure an identical, guaranteed allowance.
The more substantial, reproducible quota-consumption summary is the default;
competing estimates stay in the allowance evidence table via `alternativeTo`.

All Neon effort projections now use that default consistently when estimating
across levels is enabled. Turning estimates off does not pretend the mixed
sample is a separate measurement for any one reasoning level. Benchmark scores
and reported API costs are unchanged.
