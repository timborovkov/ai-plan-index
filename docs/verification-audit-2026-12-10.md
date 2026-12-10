# Verification audit — 10 December 2026

This audit checks three things: whether the indexed data is correct, whether it is complete, and whether missing tiers are extrapolated where the sources justify it.

**Source access limit:** the audit session could not reach most vendor pages directly. Blocked hosts included opencode.ai, x.ai, antigravity.google, chatgpt.com, platform.minimax.io, mypriors.com, tokenusage.dev and artificialanalysis.ai. Claims were checked against search-indexed copies of those pages, the public MyPriors snapshot (`latest.json.gz`, 2026-12-09, SHA-256 `fcf2850a…05ae1`) and the Real API Pricing `adopted.csv`. Edits were made only where the evidence was consistent with the repo's own recorded terms. Everything else below is listed for follow-up rather than changed.

## Applied

### Benchmarks

The [2026-12-09 import](../data/imports/priors-2026-12-09-coverage.json) used the standard importer:

- GLM 5.4 High and Low now have FrontierCode-AA 2.0, AA Intelligence Index and Terminal-Bench 4.1 results.
- AA Intelligence Index scores were filled in for four rows: GPT-6 Astra High (54.90), GPT-6 Astra Max (56.85), Kimi K3.1 Pro Max (46.55) and Qwen4-Max Xhigh (42.79). Each of these rows already had the cost from the same run, and the snapshot cost matched it exactly.

### Plan terms

- **Claude Team Standard and Premium:**
  - Added the per-session multipliers: 1.25× Pro for Standard, and 6.25× Pro or 5× Standard for Premium. No weekly multiplier is published.
  - Added the pooled API credit: $20 or $100 per seat, capped at $500 per team per month.
  - Added Fable access in `modelAccess`: Standard seats reach Fable only through paid usage credits; Premium seats can use up to half of the weekly pool.
- **Claude Ultra:** the Fable cap is now described as part of the shared weekly pool, not as extra capacity.
- **Grok Teams Super and Ultra:** fixed the checkout links, which pointed at `tier=premium`.

### Extrapolated allowances

There are 39 new rows. Each one carries a review record with blockers such as "Allowance scaled from another plan", so none of them can earn a value pick.

| Plan(s) | Model | Basis |
| --- | --- | --- |
| Grok Plus | Grok 4.7 | Premium estimate ÷ 4 (official 1:4:15:50 ratio) |
| Grok Teams Premium / Super / Ultra | Grok 4.7 | Seat equals the individual tier (xAI team docs) |
| Factory Plus | Opus 5.5 | Pro × 5 to Max ÷ 2 (anchors disagree: Max/Pro ≈ 11.8× vs published 10×) |
| Factory Plus | Grok 4.7 | Max ÷ 2 |
| Z.ai Pro / Max / Team Standard / Team Premium | GLM-5.4 | Same credit-pool calculation as Lite, using 60k / 140k / 66k / 155k weekly credits |
| OpenCode Go Teams (27 models) | All current Go models | Go cap + $5 per member, matching the existing p132 and p133 rows |
| Claude Ultra | Opus 5.5 | Max community sample × 2. The historical Ultra test implies about 1.72×, so this is an upper scenario. |
| Claude Pro | Sonnet 5.5 | New single-account quota sample, 6–8 Dec: $801.61 per month |
| Claude Max / Ultra | Sonnet 5.5 | Pro Sonnet sample × 5 / × 10 |
| Claude Team Premium | Opus 5.5 | Community report ($5,282) to Pro × 6.25 |
| Claude Team Standard | Opus 5.5 | Premium report ÷ 5 to Pro × 1.25 |

## Confirmed correct

These checks agree with the cited sources:

- **Anthropic:** every price and API rate, Max 5× and Ultra 10× Pro, the $100 and $200 Max/Ultra API credits, and the recomputed p58, p74 and p131 values plus the Fable ratio.
- **OpenAI:**
  - prices for Go, Plus, Pro 100/200/500 and Business
  - GPT-6.x API rates
  - Pro tier ratios of 10×, 20× and 50× Plus (2× and 5× Pro 100), which are consistent with sol, p12 and p14
- **GitHub Copilot:** prices and credit amounts.
- **Google:** prices, the 5× and 20× Pro quota ratios used in the alternative rows, and the Carbon and Argon rates after the 1 December change.
- **xAI:** Grok prices, the 4/15/50× pools and the Grok 4.7 rates.
- **Kimi, Z.ai, Qwen personal plans, MiMo, DeepSeek, MiniMax and Ollama:** prices, credits and rates.
- **OpenCode:** the caps that trackers confirm.
- **Coding tools:** Factory, Kiro, Command Code, Amp, Warp, Augment, JetBrains, Zed, Venice, Muse multipliers, Devin and the Cursor-to-Grok aliases.
- **Benchmarks:**
  - all Terminal model cards
  - 69 of 70 Terminal leaderboard rows
  - all Ramp rows
  - every coding.json score and cost that has a source
  - all DeepSWE pass rates

## Not applied — needs primary-source confirmation

### Prices and plan terms

- **Qwen Token Plan Team:** search snippets show Team Max at $200 rather than 180. Team Standard ($20) and Team Pro ($75) may be promotional prices against list prices of $30 and $100.
- **ChatGPT Business:** a workspace may now start with a single seat, which would make "Two or more seats" out of date.
- **Mistral Vibe Pro:**
  - p11 and p112–p114 cite a "$15 API grant under credits", but `credits.json` has no Mistral entry.
  - The $300 budget may come from a placeholder value in Mistral's billing API docs.
- **model-rates.json:** Grok rows use both `Grok` and `xAI` as the provider. The `grok-4-7-fast` long-context note is unverified.

### DeepSWE `costPerAttempt` (19 rows)

These disagree with the snapshot, though the pass rates match:

- **GPT-5.6 Sol and Terra:** about 0.77–0.8× the snapshot.
- **GPT-5.6 Luna:** about 0.2× the snapshot.
- **DeepSeek V4 Pro and V4 Flash Max:** about 5–7× the snapshot.

The live leaderboard needs checking.

### Other benchmark issues

- **T3 turnCost:** 65 rows differ from the 26 Nov–3 Dec window. The large gaps are:
  - Grok 4.7 Medium: 1.67 → 0.79
  - Gemini 4 Hydrogen Xhigh: 0.81 → 2.18. The current value is below Hydrogen High, which breaks the expected effort order.
  - GLM-5.3 High: 0.78 → 0.47
- **Terminal leaderboard:** "Inkling Small 2" xhigh is probably "Inkling Small".
- **Coding Agent Index:** Fable 5.2 High and Xhigh have identical scores and components but different costs, which may be a duplicated row.

## Still missing

### Plans

- MiniMax M Plan Scale ($200, 11.5× Go, weekly limit only)
- Ollama Team ($500, with $1,000 credit)
- ChatGPT Business Premium seat ($125)
- GitHub Copilot Business ($19) and Enterprise ($39)
- Mistral Vibe Team
- Optional, as relevant: Claude Enterprise, Cline Pass, Kilo Pass, Replit Core/Pro, Poe's higher tiers and Cursor's legacy Pro/Pro+

### Allowances that cannot be extrapolated

- **Claude Max Fable:** the only anchor is historical.
- **Fable ratios:** the README forbids borrowing another plan's value ratio.
- **No base sample to scale from:** Kimi Pro/Max/Ultra, MiniMax tiers, Synthetic, Amp, Augment, Kiro (no token conversion), JetBrains, ChatGPT Go and Business, and Google Antigravity Free.

### Benchmarks

- **Ramp SWE-Bench v2 Bash harness (mini-swe-agent, 25 rows).** These are the only Ramp rows for Kimi K3.1 and Gemini 4 Argon.
- **AA Terminal-Bench 4.1 rows** not mapped by `priors-model-map.json`:
  - Haiku 5.5 Max
  - Kimi K3.1 Pro Max cost
  - DeepSeek V4.1 Flash 1017 Max
  - GLM-5.3 Max and GLM-5.3 Flash Max
  - Qwen 3.8 Max and Flash
  - MiniMax M3.1 Flash Max
- **Models released since 1 December:** Qwen 4 35B-A3B and Ling 3.2 Flash. Both need model-map entries before they can be imported.
- **Plan models with no benchmark rows:** Composer 2.5, Qwen 3.7 Max and Plus, DeepSeek V4 Flash 0731, the undated DeepSeek V4.1 Flash and Devin SWE-2.
