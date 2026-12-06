# Coverage audit — 6 December 2026

The public MyPriors snapshot dated **4 December**, generated **5 December 04:56 UTC**, contains 44,830 observations. Its SHA-256 is `e58eb5533ba3005080e126dffb67b651e5fc0a96c5bc178496405c9f9892227e`. The [import report](priors-2026-12-04-coverage.json) records 54 additions and every skipped observation; existing measurements are preserved. This audit covers the benchmark identities in our comparison, not every benchmark in MyPriors.

Three separate questions determine coverage: is the score indexed, is the matching API task cost indexed, and is there a compatible allowance for this subscription/model? Missing any one prevents a subscription-cost coordinate. A score without a cost can still appear against monthly fee. API-cost views need no subscription allowance.

FrontierCode-AA 2.0 coverage after this update, with the default allowance assumptions (counts are model/level results, not distinct models):

| Example plan | Scores | With API cost | With subscription cost |
| --- | ---: | ---: | ---: |
| Claude Pro | 15 | 15 | 5 |
| Claude Ultra | 21 | 21 | 11 |
| Google AI Pro | 8 | 8 | 4 |
| Google AI Ultra 20× | 11 | 11 | 4 |
| Muse Code Power | 6 | 5 | 0 |
| Mistral Vibe Pro | 3 | 3 | 0 |
| MiniMax M Plan Go | 2 | 2 | 0 |
| Z.ai Coding Pro | 4 | 4 | 0 |
| Qwen Token Plan Lite | 11 | 11 | 0 |
| Kimi Pro | 2 | 2 | 0 |
| MiMo Token Plan Pro | 2 | 2 | 0 |

| Provider | Findings and changes | Remaining constraint |
| --- | --- | --- |
| Claude | Imported Sonnet 5.5 results across five reasoning levels. Added Sonnet and Haiku to paid plan access. Corrected Pro: Fable uses separately purchased usage credits; Max/Ultra include limited Fable usage. | Opus/Fable allowance samples cannot price Sonnet or Haiku. App controls and benchmark efforts are not necessarily identical. |
| Google | Made inherited Hydrogen/Neon access explicit on Pro; Ultra also includes Carbon. Existing benchmark measurements are retained. | Neon allowance samples do not establish Hydrogen/Carbon task costs. Product and regional restrictions still apply. |
| Muse | Imported Wonder, Wonder Full, Ember and Spark 1.3 observations into the comparison benchmarks. | Wonder Full has scores but no API task costs in this snapshot. Prompt limits and tier multipliers do not establish benchmark attempts per month. Contributor-mode samples remain separate from standard billing. |
| Mistral | Existing Large 4 scores and API costs are present; verified that public Pro terms do not supply a fixed API-equivalent allowance. | The $300 Medium 3.5 account report is a modeled allowance with unreported effort; it is not a measured Large 4 pool. |
| MiniMax | Added M4 benchmark results and verified access on the three listed M Plan tiers. | Relative quotas and dynamic consumption do not provide monthly API-equivalent dollars. Scale is documented but remains a catalog follow-up until its current price is verified. |
| Z.ai | Added GLM 5.4 benchmark results; listed plans already name this model. | No verified GLM 5.4 allowance measurement. Dynamic subscribe page did not expose usable price/quota evidence in this check; existing price sources were not silently marked reverified. |
| Qwen | Personal Token Plan docs now include GLM 5.4 and dated DeepSeek releases. Added exact access identities so those existing measurements can surface. | Credits vary by model, tokens, reasoning and tools. A fixed credit-to-API-dollar conversion is not justified. Team access was not inferred from personal-plan documentation. |
| Kimi | Verified the current plans name K3.1 Pro and K3 and combine monthly credits with rolling limits. | Older K2.8 samples cannot price K3.1 Pro. MyPriors' K3.1 identity was not silently aliased to Pro without release-level verification. |
| MiMo | Added missing Default-effort Terminal observations for V2.6 Pro and Flash. Published credit coefficients support the existing token-mix approach. | API-equivalent allowance still depends on cache/input/output mix. UltraSpeed is restricted to Pro/Max and is not merged with ordinary Pro measurements. |

## Primary sources reviewed

- Claude [plan terms](https://claude.com/pricing), [Sonnet 5.5](https://www.anthropic.com/claude-sonnet-5-5), [Haiku 5.5](https://www.anthropic.com/claude-haiku-5-5).
- Google [subscription comparison](https://gemini.google/us/subscriptions/?hl=en).
- Meta [Muse Code subscriptions](https://dev.meta.ai/help/subscriptions/what-is-a-muse-code-subscription).
- Mistral [pricing](https://mistral.ai/pricing/).
- MiniMax [M Plan access and usage](https://platform.minimax.io/docs/m-plan/intro) and [monthly offer terms](https://platform.minimax.io/docs/m-plan/monthly-offer).
- Z.ai [subscription page](https://z.ai/subscribe). The ZCode pricing URL returned unrelated homepage/demo content and was not used as pricing evidence.
- Qwen [personal Token Plan overview](https://docs.qwencloud.com/token-plan/personal/token-plan-personal-overview).
- Kimi [coding plan](https://www.kimi.ai/resources/coding-plan).
- MiMo [Token Plan coefficients](https://mimo.mi.com/docs/en-US/price/token-plan).

Run `bun run test` to regenerate `outputs/data-coverage-audit.json`. It audits all published plans against every selectable benchmark and records each model/effort's missing prerequisites. The UI exposes the same categories under **Models & levels · what can be plotted**, with plan access sources and limitations. Selected chart points distinguish measured API costs from costs estimated using observed, published or modeled allowances.

No new subscription allowance was invented in this update. The remaining highest-value work is obtaining current model-specific quota samples for Sonnet/Haiku, Google Carbon/Hydrogen, Muse, Kimi, MiniMax M4 and GLM 5.4, including effort, token mix, cache share, reset windows and billing mode.
