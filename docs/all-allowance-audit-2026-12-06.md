# Allowance source audit — 6 December 2026

Checked **all 179 existing allowance records and both subscription-value projections**, including alternative and historical records. This audits allowances and their API-dollar conversion, not every benchmark score. Public documentation and published sample summaries were examined; private account logs were not independently replayed.

The [complete audit manifest](../data/imports/all-allowance-audit-2026-12-06.json) contains an individual finding, source links, before/after values and reproducible calculation inputs for every row. [Pinned sample records](../data/imports/allowance-sample-records-2026-12-06.json) retain the upstream evidence under its MIT license. Source agreement is not proof that a measured quota still applies to every account.

## Corrections

All figures below are monthly API-equivalent usage, not subscription prices or cash credits unless explicitly published as such.

| Record | Before | Corrected | Reason |
| --- | ---: | ---: | --- |
| Claude Pro · Opus 5.5 | $1,200 | ≈ $1,282 | Pool original API costs and quota percentages; price documented one-hour cache writes correctly. Remove unsupported Max-effort label. |
| Claude Max · Opus 5.5 | $7,224 | ≈ $7,682 | Reprice the actual token categories, including one-hour writes. Session-to-weekly-meter attribution remains uncertain. |
| Google AI Pro · Gemini 3.8 Flash | $346 | ≈ $494 | Recover recorded API cost instead of repricing normalized tokens with a different cache mixture. Mixed Low/Medium sample; source introductory API rates. |
| OpenCode Go / Go Plus · Gemini 4 Argon | $30 / $120 | $15 / $60 | Current published model-specific caps. |
| OpenCode Go / Go Plus · Kimi K3.1 Pro | $15 / $60 | $60 / $120 | Current published model-specific caps. |
| Z.ai Coding Lite · GLM-5.4 | Unknown | ≈ $107–213 | Published debit coefficients and API prices now permit a conversion under the stated token mix. Range represents peak/off-peak usage. |
| Z.ai Max · Flash promotion upper bound | $1,343 | $1,344 | Correct rounding of the same credit formula. |

The earlier Neon correction remains: Pro ≈ $342, Ultra 5× ≈ $2,132, Ultra 20× ≈ $7,007. The competing $10,000 Ultra estimate remains visible as an alternative, not an effort-specific allowance. See [the original Neon audit](allowance-audit-2026-12-06.md#follow-up-correct-the-neon-allowance-data-not-just-its-connectors).

Four obsolete OpenCode rows (GLM-5.2 and Kimi K2.7 Code, two tiers each) are retained as historical. The old ChatGPT Plus GPT-6.1 Sol $299 record is also excluded: its source says both $67.94/week ($271.76 over four weeks) and normalized tokens implying $298.652. Its Max-effort attribution was unsupported. Neither result has been substituted as verified.

Z.ai Flash promotional rates apply 24 November–24 December inclusive. The regular records start 25 December. Comparisons, discovery exports and workload rankings use the snapshot date to select the applicable record; the evidence ledger retains both. Future builds must advance the snapshot date.

## Provider findings

- **ChatGPT:** November Low-effort probes reproduce the stored GPT-6.2 tier estimates. Tier scaling, output charging and transfer to different workloads remain assumptions. The $1,271/week GPT-6 Astra source explicitly says Xhigh; restored that attribution. TokenUsage and Plus meter-test estimates agree with their published source but do not independently validate every Pro tier.
- **Claude:** Corrected the two Opus conversions above. [Anthropic's pricing comparison](https://claude.com/pricing) explicitly confirms Fable's 50% weekly cap on Max and Ultra. Full use can combine Fable with Opus; quota percentages are not equal API-dollar shares. The sampled Ultra mixed scenario remains $705/week Fable plus $1,710.50/week Opus, or $9,662 over four weeks. Separate Platform credits are not added to the subscription pool.
- **Google:** Original token/meter summaries support the corrected Neon and Flash calculations. TokenUsage and tiny Priors probes are alternatives, not independent quotas to assign to different reasoning levels. Flash's source API prices are introductory through 31 December; recheck before repricing later usage.
- **Grok:** Official relative tier ratios agree, but the absolute dollar estimates still descend from a legacy SuperGrok sample. Current Build/Grok sharing does not establish the absolute pool. Third-party models are not included.
- **Factory:** Current rolling windows and model multipliers are published; absolute dollars depend on community samples and a two-week-equivalent month assumption. Pro has a conflicting newer sample without synchronized end readings. No false reconciliation or new hosted-agent quota was invented.
- **Devin:** Desktop Max estimates reproduce one/two-percentage-point probes; cache-heavy and output-heavy workloads are not established. Pro's input-as-cache-write valuation remains an assumption. Hosted capacity stays unknown.
- **Muse:** Recomputed all four Contributor-tier estimates from the original weekly token categories and Contributor prices, not Standard API rates. The underlying September observation and higher-tier scaling remain limitations.
- **Mistral:** The $300 Vibe estimate is an account report, not an official quota. Large 4 access is confirmed but its model-specific allowance is not; no automatic $300 transfer.
- **OpenCode:** Checked each existing model/tier cap. Corrected four caps and retired four obsolete entries. All models draw from a shared pool; separate rolling limits also apply. A published cap does not resolve any incompatible API-rate flags.
- **Z.ai:** Recomputed each tier's credits using fresh/cache/output debits, API prices, peak/off-peak schedules and the explicitly assumed token mix. Filled GLM-5.4 and separated Flash promotion dates.
- **MiMo:** All eight tier/model calculations reproduce published credits and USD token prices. The nighttime 0.8× debit gives 1.25× capacity. Models share credits.
- **DeepRelay:** All six calculations reproduce separate input/output caps and model multipliers. Input is binding under the modeled mix; unused output quota is not counted as interchangeable input.
- **Qwen:** All seven credit-cap conversions reproduce the old nearly-all-input probe. The experiment's mainland billing schedule and international API valuation are distinct. Current burn rates, cache and output behavior remain unverified; these are not measured coding allowances.
- **MiniMax, Kimi, Synthetic and Kiro:** Checked every existing tier. Relative usage, reset windows or credits without a reproducible token conversion do not establish API dollars. Unknowns remain unknown. Kimi's old mixed K2.8/K3 sample does not price current K3.1 usage.
- **Ollama, Warp, Command Code, Copilot, Venice and Zed:** Published balances and applicable model/rate terms checked individually. Zed's $5 balance at a 10% markup buys about $4.55 of provider-priced tokens. Copilot Flex is variable; Warp's inference-only scenario excludes other things that can consume credits. No welcome grants or top-ups were added.

## Coverage and checks

The audit distinguishes published caps, arithmetic reproduced from a source, limited samples, unknown values, alternatives and historical/conflicting records. None of these status labels automatically promotes an estimate into a recommendation.

Automated checks cover all 179 IDs and both projections, replay 122 calculations, recalculate corrected Opus and Flash values from archived upstream token records, and verify promotion boundaries. Browser regression checks cover current versus retired/promotion rows at mobile and desktop widths.

## Individual records

Amounts are the ledger's nominal values, before any explicitly source-reported measurement range is applied at runtime. A retained value can be uncertain or historical; read its status and linked audit finding. Identical model rows in different plans were checked separately.

| ID | Plan | Model | Monthly API value | Audit result |
| --- | --- | --- | ---: | --- |
| `opus` | Claude Ultra | Opus 5.5 | $13,210 | historical |
| `sol` | ChatGPT Pro 200 | GPT-6.2 Sol | $3,880 | source-limited |
| `neon` | Google AI Ultra | Gemini 4 Neon | $9,610 | historical |
| `p3` | Grok Ultra | Grok 4.7 | $4,040 | source-limited |
| `p4` | Grok Super | Grok 4.7 | $1,212 | source-limited |
| `p5` | Grok Premium | Grok 4.7 | $323 | source-limited |
| `p6` | Factory Max | Grok 4.7 | $2,854 | source-limited |
| `p7` | Factory Max | Opus 5.5 | $1,058.45 | source-limited |
| `p8` | Factory Pro | Opus 5.5 | $90 | source-limited |
| `p9` | Devin Max | GPT-6.2 Sol | $596–$744 | source-limited |
| `p10` | Devin Pro | Opus 5.5 | $122.61 | source-limited |
| `p11` | Mistral Vibe Pro | Mistral Medium 3.5 | $300 | source-limited |
| `p12` | ChatGPT Pro 200 | GPT-6.2 Astra | $3,062 | source-limited |
| `p13` | ChatGPT Pro 100 | GPT-6.2 Sol | $1,942.4 | source-limited |
| `p14` | ChatGPT Pro 500 | GPT-6.2 Sol | $9,712 | source-limited |
| `p15` | OpenCode Go | Kimi K3 | $15 | published-cap |
| `p16` | OpenCode Go Plus | Kimi K3 | $60 | published-cap |
| `p17` | OpenCode Go | Grok 4.7 | $15 | published-cap |
| `p18` | OpenCode Go Plus | Grok 4.7 | $60 | published-cap |
| `p19` | OpenCode Go | Gemini 4 Argon | $15 | corrected |
| `p20` | OpenCode Go Plus | Gemini 4 Argon | $60 | corrected |
| `p21` | OpenCode Go | Qwen3.8 Max | $15 | published-cap |
| `p22` | OpenCode Go Plus | Qwen3.8 Max | $60 | published-cap |
| `p23` | OpenCode Go | Qwen4 Max | $15 | published-cap |
| `p24` | OpenCode Go Plus | Qwen4 Max | $60 | published-cap |
| `p25` | OpenCode Go | GLM-5.2 | $60 | retired |
| `p26` | OpenCode Go Plus | GLM-5.2 | $180 | retired |
| `p27` | OpenCode Go | Kimi K2.7 Code | $60 | retired |
| `p28` | OpenCode Go Plus | Kimi K2.7 Code | $180 | retired |
| `p29` | OpenCode Go | DeepSeek V4 Pro | $15 | published-cap |
| `p30` | OpenCode Go Plus | DeepSeek V4 Pro | $60 | published-cap |
| `p31` | OpenCode Go | GPT-5.6 Luna | $15 | published-cap |
| `p32` | OpenCode Go Plus | GPT-5.6 Luna | $60 | published-cap |
| `p33` | OpenCode Go | GPT-6 Luna | $15 | published-cap |
| `p34` | OpenCode Go Plus | GPT-6 Luna | $60 | published-cap |
| `p35` | OpenCode Go | MiniMax M3 | $60 | published-cap |
| `p36` | OpenCode Go Plus | MiniMax M3 | $180 | published-cap |
| `p37` | OpenCode Go | MiniMax M3.1 Flash | $20 | published-cap |
| `p38` | OpenCode Go Plus | MiniMax M3.1 Flash | $80 | published-cap |
| `p39` | OpenCode Go | GLM-5.3 Flash | $60 | published-cap |
| `p40` | OpenCode Go Plus | GLM-5.3 Flash | $180 | published-cap |
| `p41` | OpenCode Go | Qwen3.8 Flash | $30 | published-cap |
| `p42` | OpenCode Go Plus | Qwen3.8 Flash | $90 | published-cap |
| `p43` | OpenCode Go | Hy4 | $60 | published-cap |
| `p44` | OpenCode Go Plus | Hy4 | $240 | published-cap |
| `p45` | OpenCode Go | MiMo V2.6 Flash | $60 | published-cap |
| `p46` | OpenCode Go Plus | MiMo V2.6 Flash | $120 | published-cap |
| `p47` | OpenCode Go | Claude Haiku 5.5 | $15 | published-cap |
| `p48` | OpenCode Go Plus | Claude Haiku 5.5 | $60 | published-cap |
| `p49` | Z.ai Coding Lite | GLM-5.3 | $69–$138 | recomputed |
| `p50` | Z.ai Coding Lite | GLM-5.3 Flash | $24–$48 (from 2026-12-25) | recomputed |
| `p51` | Z.ai Coding Lite | GLM-5.3 Flash through Dec 24 | $48–$96 | recomputed |
| `p52` | Z.ai Coding Pro | GLM-5.3 | $415–$831 | recomputed |
| `p53` | Z.ai Coding Pro | GLM-5.3 Flash | $144–$288 (from 2026-12-25) | recomputed |
| `p54` | Z.ai Coding Pro | GLM-5.3 Flash through Dec 24 | $288–$576 | recomputed |
| `p55` | Z.ai Coding Max | GLM-5.3 | $969–$1,939 | recomputed |
| `p56` | Z.ai Coding Max | GLM-5.3 Flash | $336–$672 (from 2026-12-25) | recomputed |
| `p57` | Z.ai Coding Max | GLM-5.3 Flash through Dec 24 | $672–$1,344 | recomputed |
| `p58` | Claude Pro | Opus 5.5 | $1,281.79 | corrected |
| `p59` | ChatGPT Plus | GPT-6.1 Sol | $299 | unresolved |
| `p60` | Google AI Pro | Gemini 4 Neon | $341.96 | recomputed |
| `p61` | Google AI Pro | Gemini 3.8 Flash | $493.66 | corrected |
| `p62` | Google AI Ultra 5× | Gemini 4 Neon | $2,131.51 | recomputed |
| `p63` | Google AI Ultra 20× | Gemini 4 Neon | $7,006.9 | recomputed |
| `p64` | ChatGPT Pro 200 | GPT-6 Astra | $5,526.58 | clarified |
| `p65` | ChatGPT Pro 200 | GPT-6 Astra | $6,200 | source-limited |
| `p66` | ChatGPT Pro 200 | GPT-6.1 Sol | $4,100 | source-limited |
| `p67` | ChatGPT Pro 100 | GPT-6.1 Sol | $2,000 | source-limited |
| `p68` | ChatGPT Pro 100 | GPT-6 Astra | $3,100 | source-limited |
| `p69` | ChatGPT Pro 100 | GPT-6 Luna | $1,600 | source-limited |
| `p70` | ChatGPT Pro 500 | GPT-6.1 Sol | $10,000 | source-limited |
| `p71` | ChatGPT Plus | GPT-6.1 Sol | $200 | source-limited |
| `p72` | Claude Pro | Opus 5.5 | $990 | source-limited |
| `p73` | Claude Max | Opus 5.5 | $4,900 | source-limited |
| `p74` | Claude Max | Opus 5.5 | $7,681.94 | corrected |
| `p75` | Claude Ultra | Opus 5.5 | $9,900 | source-limited |
| `p76` | Kimi Plus | K2.8 Preview + K3 | $38.57 | source-limited |
| `p77` | OpenCode Go | Kimi K3.1 Pro | $60 | corrected |
| `p78` | OpenCode Go Plus | Kimi K3.1 Pro | $120 | corrected |
| `p79` | OpenCode Go | DeepSeek V4.1 Flash | $100 | published-cap |
| `p80` | OpenCode Go Plus | DeepSeek V4.1 Flash | $200 | published-cap |
| `p81` | OpenCode Go | GLM-5.3 | $200 | published-cap |
| `p82` | OpenCode Go Plus | GLM-5.3 | $400 | published-cap |
| `p83` | Google AI Pro | Gemini 4 Neon | $158 | unresolved |
| `p84` | Grok Premium | Third-party models | $0 | published-cap |
| `p85` | Grok Super | Third-party models | $0 | published-cap |
| `p86` | Grok Ultra | Third-party models | $0 | published-cap |
| `p87` | Grok Ultra | Grok and Composer | Unknown | unquantified |
| `p88` | Z.ai Coding Lite | GLM-5.4 | $106.58–$213.16 | filled |
| `p89` | Devin Pro | Hosted Devin | Unknown | unquantified |
| `p90` | Factory Pro | Cloud Droid | Unknown | unquantified |
| `p91` | Synthetic Go | DeepSeek V4.1 Flash, Kimi K3.1 Pro, GLM and other models | Unknown | unquantified |
| `p92` | Synthetic Standard | DeepSeek V4.1 Flash, Kimi K3.1 Pro, GLM and other models | Unknown | unquantified |
| `p93` | Synthetic Big | DeepSeek V4.1 Flash, Kimi K3.1 Pro, GLM and other models | Unknown | unquantified |
| `p94` | Synthetic Bigger | DeepSeek V4.1 Flash, Kimi K3.1 Pro, GLM and other models | Unknown | unquantified |
| `p95` | MiniMax M Plan Go | MiniMax M3.1 Flash | Unknown | unquantified |
| `p96` | MiniMax M Plan Explore | MiniMax M3.1 Flash | Unknown | unquantified |
| `p97` | MiniMax M Plan Build | MiniMax M3.1 Flash | Unknown | unquantified |
| `p98` | Kimi Plus | Kimi K3.1 Pro | Unknown | unquantified |
| `p99` | Kimi Pro | Kimi K3.1 Pro | Unknown | unquantified |
| `p100` | Kimi Max | Kimi K3.1 Pro | Unknown | unquantified |
| `p101` | Kimi Ultra | Kimi K3.1 Pro | Unknown | unquantified |
| `p102` | DeepSeek direct API | DeepSeek V4.1 Flash | $10 | published-cap |
| `p103` | Command Code Go | DeepSeek V4.1 Flash | $10 | published-cap |
| `p104` | Command Code GOAT | DeepSeek V4.1 Flash | $100 | published-cap |
| `p105` | Command Code Pro | DeepSeek V4.1 Flash | $110 | published-cap |
| `p106` | DeepRelay Base | DeepSeek V4.1 Flash | $4.85–$9.71 | recomputed |
| `p107` | DeepRelay Base | Kimi K3.1 Pro | $4.92 | recomputed |
| `p108` | DeepRelay Base | GLM-5.3 Flash | $10.15 | recomputed |
| `p109` | DeepRelay Plus | DeepSeek V4.1 Flash | $24.27–$48.54 | recomputed |
| `p110` | DeepRelay Plus | Kimi K3.1 Pro | $24.62 | recomputed |
| `p111` | DeepRelay Plus | GLM-5.3 Flash | $50.75 | recomputed |
| `p112` | Mistral Vibe Pro | DeepSeek V4.1 Flash | $300 | historical |
| `p113` | Mistral Vibe Pro | GLM-5.3 Flash | $300 | historical |
| `p114` | Mistral Vibe Pro | Mistral Large 4 | $300 | historical |
| `p115` | MiMo Token Plan Lite | MiMo V2.6 Pro | $5.94–$7.42 | recomputed |
| `p116` | MiMo Token Plan Lite | MiMo V2.6 Flash | $5.74–$7.18 | recomputed |
| `p117` | MiMo Token Plan Standard | MiMo V2.6 Pro | $15.93–$19.91 | recomputed |
| `p118` | MiMo Token Plan Standard | MiMo V2.6 Flash | $15.4–$19.25 | recomputed |
| `p119` | MiMo Token Plan Pro | MiMo V2.6 Pro | $55.03–$68.79 | recomputed |
| `p120` | MiMo Token Plan Pro | MiMo V2.6 Flash | $53.2–$66.5 | recomputed |
| `p121` | MiMo Token Plan Max | MiMo V2.6 Pro | $118.75–$148.43 | recomputed |
| `p122` | MiMo Token Plan Max | MiMo V2.6 Flash | $114.8–$143.5 | recomputed |
| `p123` | Devin Max | Opus 5.5 | $539–$548 | source-limited |
| `p124` | Devin Max | Fable 5.2 | $400–$600 | source-limited |
| `p125` | Devin Max | GPT-6.2 Astra | $305–$505 | source-limited |
| `p126` | Devin Max | Gemini 4 Neon | $405–$470 | source-limited |
| `p127` | Devin Max | GPT-6.1 Terra | $374–$561 | source-limited |
| `p128` | Google AI Pro | Gemini 4 Neon | $411–$420 | alternative |
| `p129` | Google AI Ultra 5× | Gemini 4 Neon | $2,402 | alternative |
| `p130` | Qwen Token Plan Standard | Qwen4-Max | $87.76 | historical |
| `p131` | Claude Ultra | Fable 5.2 | $2,820 | historical |
| `p132` | OpenCode Go Teams | DeepSeek V4.1 Flash | $105 | published-cap |
| `p133` | OpenCode Go Teams | DeepSeek V4 Pro | $20 | published-cap |
| `p134` | Kiro Pro | Kiro model picker | Unknown | unquantified |
| `p135` | Kiro Pro+ | Kiro model picker | Unknown | unquantified |
| `p136` | Kiro Pro Max | Kiro model picker | Unknown | unquantified |
| `p137` | Kiro Power | Kiro model picker | Unknown | unquantified |
| `p138` | Ollama Pro | Kimi K3.1 Pro | $60 | published-cap |
| `p139` | Ollama Pro | GLM-5.3 | $60 | published-cap |
| `p140` | Ollama Pro | GLM-5.3 Flash | $60 | published-cap |
| `p141` | Ollama Pro | MiniMax M3.1 Flash | $60 | published-cap |
| `p142` | Ollama Max | Kimi K3.1 Pro | $300 | published-cap |
| `p143` | Ollama Max | GLM-5.3 | $300 | published-cap |
| `p144` | Ollama Max | GLM-5.3 Flash | $300 | published-cap |
| `p145` | Ollama Max | MiniMax M3.1 Flash | $300 | published-cap |
| `p146` | Warp Build | GPT-6.2 Sol High | $20 | published-cap |
| `p147` | Warp Build | GPT-6.2 Astra High | $20 | published-cap |
| `p148` | Warp Build | Grok 4.7 High | $20 | published-cap |
| `p149` | Warp Max | GPT-6.2 Sol High | $200 | published-cap |
| `p150` | Warp Max | GPT-6.2 Astra High | $200 | published-cap |
| `p151` | Warp Max | Grok 4.7 High | $200 | published-cap |
| `p152` | Warp Business | GPT-6.2 Sol High | $20 | published-cap |
| `p153` | Warp Business | GPT-6.2 Astra High | $20 | published-cap |
| `p154` | Warp Business | Grok 4.7 High | $20 | published-cap |
| `p155` | ChatGPT Plus | GPT-6.2 Sol | $230.46 | source-limited |
| `neon-medium-tokenusage-ultra20` | Google AI Ultra 20× | Gemini 4 Neon | $10,000 | alternative |
| `neon-medium-tokenusage-ultra5` | Google AI Ultra 5× | Gemini 4 Neon | $2,600 | alternative |
| `neon-medium-tokenusage-pro` | Google AI Pro | Gemini 4 Neon | $520 | alternative |
| `muse-code-everyday-muse-spark-1-3-contributor` | Muse Code Everyday | Muse Spark 1.3 Contributor | $3.07 | source-limited |
| `muse-code-high-muse-spark-1-3-contributor` | Muse Code High | Muse Spark 1.3 Contributor | $15.34 | source-limited |
| `muse-code-power-muse-spark-1-3-contributor` | Muse Code Power | Muse Spark 1.3 Contributor | $61.36 | source-limited |
| `muse-code-maximum-muse-spark-1-3-contributor` | Muse Code Maximum | Muse Spark 1.3 Contributor | $245.45 | source-limited |
| `qwen-token-plan-lite-qwen3-7-plus` | Qwen Token Plan Lite | Qwen3.7 Plus | $31.97 | source-limited |
| `qwen-token-plan-essential-qwen3-7-plus` | Qwen Token Plan Essential | Qwen3.7 Plus | $71.94 | source-limited |
| `qwen-token-plan-standard-qwen3-7-plus` | Qwen Token Plan Standard | Qwen3.7 Plus | $127.9 | source-limited |
| `qwen-token-plan-pro-qwen3-7-plus` | Qwen Token Plan Pro | Qwen3.7 Plus | $319.74 | source-limited |
| `qwen-token-plan-team-standard-qwen3-7-plus` | Qwen Token Plan Team Standard | Qwen3.7 Plus | $39.97 | source-limited |
| `qwen-token-plan-team-pro-qwen3-7-plus` | Qwen Token Plan Team Pro | Qwen3.7 Plus | $159.87 | source-limited |
| `qwen-token-plan-team-max-qwen3-7-plus` | Qwen Token Plan Team Max | Qwen3.7 Plus | $399.68 | source-limited |
| `z-ai-coding-team-standard-glm-5-3` | Z.ai Coding Team Standard | GLM-5.3 | $457.23–$914.46 | recomputed |
| `z-ai-coding-team-premium-glm-5-3` | Z.ai Coding Team Premium | GLM-5.3 | $1,073.8–$2,147.6 | recomputed |
| `copilot-pro` | GitHub Copilot Pro | GPT-6.2 Sol | $15 | published-cap |
| `copilot-pro-plus` | GitHub Copilot Pro+ | GPT-6.2 Sol | $70 | published-cap |
| `copilot-max` | GitHub Copilot Max | GPT-6.2 Sol | $200 | published-cap |
| `zed-pro` | Zed Pro | GPT-6.1 Sol | $4.55 | recomputed |
| `venice-pro-plus` | Venice Pro Plus | GPT-6.2 Sol | $75 | published-cap |
| `venice-max` | Venice Max | GPT-6.2 Sol | $225 | published-cap |
| `mistral-large4-access` | Mistral Vibe Pro | Mistral Large 4 | Unknown | unquantified |

### Subscription projections

- **GPT-6.2 Astra — source-limited:** Current Priors model page matches the 7.7× Plus / 15× Pro values. One-app T3 Code population, Nov 28–Dec 4; source token mix is explicit. Rounded ratios are not a universal quota and raw user logs were not replayed.
- **Fable 5.2 — source-limited:** Pinned snapshot supports 13.6× Fable-only allocation and the alternative mixed Fable/Opus pool. $705/week Fable plus $1,710.50/week Opus ×4 = $9,662 total, not $2,720 plus a full Opus allowance. The current official pricing comparison explicitly limits Fable to 50% of weekly usage on Max and Ultra; the API-dollar amounts come from the dated sample, not a published dollar quota.

### Status counts

- historical: 7
- source-limited: 41
- published-cap: 63
- corrected: 7
- retired: 4
- recomputed: 29
- unresolved: 2
- clarified: 1
- unquantified: 19
- filled: 1
- alternative: 5

Follow-up: the [Google model coverage audit](google-model-audit-2026-12-06.md) also checks missing model mappings. It retires p61 from current consumer comparisons based on the current Antigravity access table, while preserving its corrected historical arithmetic.
