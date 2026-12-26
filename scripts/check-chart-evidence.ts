import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
const report: {
  additions: {
    model: string;
    effort: string;
    observation: { value: number; costUsd: number; harness: string };
  }[];
} = JSON.parse(
  await readFile(
    new URL(
      "../data/imports/terminal-chart-audit-2026-12-06.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const rows: TerminalRun[] = JSON.parse(
  await readFile(
    new URL("../data/benchmarks/terminal-model-cards.json", import.meta.url),
    "utf8",
  ),
);
for (const addition of report.additions) {
  const row = rows.find(
    (r) => r.model === addition.model && r.effort === addition.effort,
  );
  assert(row);
  assert.equal(row.fraction, addition.observation.value / 100);
  assert.equal(row.costPerTrial, addition.observation.costUsd);
  assert.equal(
    row.harness.toLowerCase(),
    addition.observation.harness.toLowerCase(),
  );
}
const html = await readFile(
  new URL("../outputs/AI subscription value.html", import.meta.url),
  "utf8",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
});
try {
  for (const width of [320, 390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      colorScheme: "dark",
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://evidence.invalid/**", (r) =>
      r.fulfill({ contentType: "text/html", body: html }),
    );
    await page.goto(
      "http://evidence.invalid/compare/?showLevels=1&benchmark=terminal&focus=",
    );
    assert.deepEqual(
      await page.evaluate(() =>
        planAllowanceRows("Z.ai Coding Lite")
          .filter((r) => r.workloadModel === "GLM-5.3 Flash")
          .map((r) => r.id),
      ),
      ["p50"],
      "only the current Flash allowance feeds comparisons",
    );
    assert(
      await page.evaluate(() => !budgetRows.some((r) => r.inactiveAsOf)),
      "future/expired prices excluded from workload rankings",
    );
    assert(
      await page.evaluate(() =>
        comparisonCandidates(planByName.get("OpenCode Go")!).every(
          (r) => !["p25", "p27"].includes(r.id ?? ""),
        ),
      ),
      "retired models cannot supply current allowances",
    );
    assert(
      await page.evaluate(() =>
        comparisonCandidates(planByName.get("ChatGPT Plus")!, true).every(
          (r) => r.id !== "p59",
        ),
      ),
      "showing historical resets cannot restore a conflicting quota record",
    );
    assert.equal(
      await page.locator(".score-dot.active").count(),
      0,
      "no automatic highlighted points",
    );
    assert.equal(
      await page.evaluate(() => scoreFocus),
      "",
      "default readout is not an inspected/pinned point",
    );
    assert.equal(
      await page.locator(".frontier-legend,.frontier-line").count(),
      0,
    );
    assert.match(
      await page.locator(".rank-value").first().innerText(),
      /≈/,
      "subscription costs always look approximate",
    );
    const older = page.locator(
      '.point-toggle[data-level-model="GPT-6.3 Astra"][data-level="Max"]',
    );
    await older.focus();
    await page.keyboard.press("Enter");
    assert.match(
      await page.locator("#scoreHighlights").innerText(),
      /GPT-6.3 Astra Max[\s\S]*Estimated subscription cost/,
    );
    assert.match(
      await page.locator("#scorePeek").innerText(),
      /Estimated from the subscription\/API value ratio/,
    );
    await page.locator("#clearScoreHighlights").click();
    assert.equal(await page.locator(".score-dot.active").count(), 0);
    assert.equal(await page.evaluate(() => scoreFocus), "");
    assert.doesNotMatch(
      await page.locator("#scoreReadout").innerText(),
      /GPT-6.3 Astra · Max/,
    );
    assert.equal(
      await page.locator(".score-inspected-point:visible").count(),
      0,
    );
    await page.reload();
    assert.equal(
      await page.locator(".score-dot.active").count(),
      0,
      "clear stays clear after reload",
    );
    assert.equal(await page.evaluate(() => scoreFocus), "");
    await older.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    assert.equal(
      await page.evaluate(() => scoreFocus),
      "",
      "unpinning last point also clears inspection",
    );
    // Only Opus 5.6 is near the top of Terminal-Bench, so no cheaper rival has to
    // be ruled out there. Intelligence Index v5.0.2 has several close plans.
    assert.equal(await page.locator(".value-evidence-note").count(), 0);
    const terminalPage = page.url();
    await page.goto(
      "http://evidence.invalid/compare/?showLevels=1&benchmark=intelligence&focus=",
    );
    assert.equal(
      await page.locator(".value-evidence-note").getAttribute("open"),
      null,
    );
    await page.locator(".value-evidence-note summary").click();
    assert.equal(
      await page.locator(".value-evidence-note li").count(),
      4,
      "one explanation per plan",
    );
    const copy = await page.locator(".value-evidence-note").innerText();
    assert.doesNotMatch(
      copy,
      /editorial|unquantified|contender|review due|Sample date unknown|configuration/,
    );
    await page.goto(terminalPage);
    const harnesses = () =>
      page.evaluate(() =>
        plottedScorePoints
          .filter((p) => p.context?.toLowerCase() !== "mini-swe-agent")
          .map((p) => [p.model, p.effort, p.context].join(" | "))
          .sort(),
      );
    assert.deepEqual(
      await harnesses(),
      [],
      "the flagship lines all ran in the shared Terminal agent",
    );
    // Max-effort Luna and Haiku runs exist only in their vendors' own agents;
    // small model lines plot once a plan's run selects them.
    await page.goto(
      "http://evidence.invalid/compare/?showLevels=1&benchmark=terminal&focus=&runs=" +
        encodeURIComponent(
          JSON.stringify([
            ["ChatGPT Pro 200", "GPT-6 Luna", "Max"],
            ["Claude Ultra", "Haiku 5.5", "Max"],
          ]),
        ),
    );
    assert.deepEqual(
      await harnesses(),
      ["GPT-6 Luna | Max | Codex", "Haiku 5.5 | Max | Claude Code"],
      "only the two vendor-harness runs leave the shared Terminal agent",
    );
    assert.match(
      (await page.locator(".plot-method").textContent()) ?? "",
      /These runs used different agents/,
      "mixed agents are disclosed on the chart",
    );
    await page.goto(
      "http://evidence.invalid/compare/?showLevels=1&benchmark=terminal&focus=",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.locator("#plotValue").selectOption("attemptCost");
    await page
      .locator(
        '.point-toggle[data-level-model="GPT-6.3 Astra"][data-level="Max"]',
      )
      .focus();
    await page.keyboard.press("Enter");
    assert.match(
      await page.locator("#scoreHighlights").innerText(),
      /Reported API cost/,
    );
    // All Neon efforts must use the corrected primary quota sample, never
    // silently switch to the alternative TokenUsage estimate at Medium.
    await page.locator("#plotValue").selectOption("tasks");
    await page.locator("#clearScoreHighlights").click();
    const neon = await page.evaluate(() =>
      plottedScorePoints
        .filter((p) => p.model === "Gemini 4 Neon")
        .map((p) => ({
          effort: p.effort,
          score: p.score,
          cost: p.apiTaskCost,
          allowance: p.usedAllowance?.[0],
          tasks: p.low,
        })),
    );
    assert.equal(neon.length, 4);
    assert(
      await page.evaluate(() =>
        ["p60", "p62", "p63"].every(
          (id) =>
            (budgetScenario(data.capacity.find((r) => r.id === id)!, "High")
              .tasks?.[0] ?? 0) > 0,
        ),
      ),
      "workload tables use the same mixed-sample projection",
    );
    for (const p of neon) {
      // The cautious end of two readings: Priors 48× and DevForth’s main-model limit.
      assert.equal(p.allowance, Math.min(199.99 * 48, 3479));
      assert(p.allowance != null && p.cost != null);
      assert(Math.abs(p.tasks - (p.allowance * p.score) / 100 / p.cost) < 1e-8);
    }
    assert(
      await page.evaluate(
        () =>
          !scoreAllowanceCandidates(
            planByName.get("Google AI Ultra 20×")!,
          ).some((r) => r.alternativeTo),
      ),
      "alternative allowances never silently enter the curve",
    );
    assert(
      await page.evaluate(
        () =>
          !scoreAllowanceCandidates(planByName.get("Claude Ultra")!).some(
            (r) => r.id === "p75" || r.alternativeTo,
          ) &&
          !scoreAllowanceCandidates(planByName.get("Claude Pro")!).some(
            (r) => r.id === "p72",
          ) &&
          !scoreAllowanceCandidates(planByName.get("Claude Max")!).some(
            (r) => r.id === "p73",
          ),
      ),
      "Claude tokenusage rows stay cross-checks, not primary picks",
    );
    assert.deepEqual(
      await page.evaluate(() => {
        const pick = (name: string, model: string, effort: string) => {
          const plan = planByName.get(name)!;
          const { rows } = scoreCandidates(plan, { model, effort });
          const row = rows.find(
            (r) =>
              r.projectionBasis === "subscription-value-ratio" &&
              (r.workloadModel === model || r.model === model),
          );
          const amounts = row
            ? plotAmounts(
                budgetScenario(row, effort),
                "frontier",
                "turns",
                plan.price,
              )
            : null;
          return {
            ratio: row?.apiValueRatio,
            low: row?.low,
            high: row?.high,
            hasTurns: !!amounts,
          };
        };
        return {
          ultra: pick("Claude Ultra", "Opus 5.6", "Medium"),
          pro: pick("Claude Pro", "Opus 5.6", "Medium"),
          max: pick("Claude Max", "Opus 5.6", "Medium"),
          team: pick("Claude Team Premium", "Opus 5.6", "Medium"),
        };
      }),
      {
        // The range runs from the lower to the higher of the MyPriors ratio
        // and DevForth's measured plan limit.
        ultra: { ratio: 57.3, low: 11460, high: 11462, hasTurns: true },
        pro: { ratio: 58.1, low: 1146, high: 1162, hasTurns: true },
        max: { ratio: 58.4, low: 5731, high: 5840, hasTurns: true },
        team: { ratio: 42, low: 5250, high: 6279, hasTurns: true },
      },
      "Claude Opus Medium turns use the measured 5.6 ratios at normal limits",
    );
    assert(
      await page.evaluate(() =>
        data.capacity.some(
          (r) => r.id === "neon-medium-tokenusage-ultra20" && r.low === 10000,
        ),
      ),
      "alternative source remains in evidence ledger",
    );
    const trails = page.locator(
      '.level-trails polyline[data-series="Google AI Ultra 20× · Gemini 4 Neon"]',
    );
    assert.equal(await trails.count(), 1);
    assert.equal(
      await trails.getAttribute("data-levels"),
      "Low,Medium,High,Xhigh",
      "one audited allowance basis across reasoning levels",
    );
    assert.equal(await trails.getAttribute("stroke-dasharray"), null);
    await page
      .locator(
        '.point-toggle[data-level-model="Gemini 4 Neon"][data-level="Medium"]',
      )
      .focus();
    await page.keyboard.press("Enter");
    assert.match(
      await page.locator("#scoreHighlights").innerText(),
      /\$3,500–\$10,000 API value\/month · mypriors.com/,
    );
    await page
      .locator(
        '.point-toggle[data-level-model="Gemini 4 Neon"][data-level="Low"]',
      )
      .focus();
    await page.keyboard.press("Enter");
    assert.match(
      await page.locator("#scoreHighlights").innerText(),
      /\$3,500–\$10,000 API value\/month · mypriors.com/,
    );
    assert.match(
      await page.locator("#scoreFigureTitle").innerText(),
      /resolved tasks/,
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: `outputs/neon-evidence-${width}.png`,
      fullPage: true,
    });
    await page.locator("#plotValue").selectOption("attemptCost");
    assert.equal(await trails.count(), 1);
    assert.equal(
      await trails.getAttribute("data-levels"),
      "Low,Medium,High,Xhigh",
      "reported API-cost runs retain their complete curve",
    );
    assert.equal(await trails.getAttribute("stroke-dasharray"), null);
    await page.locator("#plotValue").selectOption("value");
    const googleValue = page.locator(".monthly-value-row").filter({
      has: page.locator('[data-monthly-plan="Google AI Ultra 20×"]'),
    });
    assert.match(
      await googleValue.innerText(),
      /9,142/,
      "monthly value uses the same corrected sample",
    );
    await page.locator("#plotValue").selectOption("subscriptionCost");
    await page.evaluate(() => {
      $("allowEffortEstimates").checked = false;
      renderChart();
    });
    assert(
      await page.evaluate(
        () =>
          plottedScorePoints.filter((p) => p.model === "Gemini 4 Neon").length >
            0 &&
          plottedScorePoints
            .filter((p) => p.model === "Gemini 4 Neon")
            .every((p) => p.row.projectionBasis === "subscription-value-ratio"),
      ),
      "with estimates off, Neon uses its sourced value-ratio rather than a relabeled mixed sample",
    );
    assert.equal(
      await page.evaluate(
        () =>
          budgetScenario(data.capacity.find((r) => r.id === "p63")!, "High")
            .tasks,
      ),
      null,
      "workload tables also respect the estimates setting",
    );
    await page.evaluate(() => {
      $("allowEffortEstimates").checked = true;
      renderChart();
    });
    await page.locator("#clearScoreHighlights").click();
    await page.mouse.move(0, 0);
    await page.screenshot({
      path: `outputs/chart-evidence-${width}.png`,
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Chart source and selection checks passed at " + width + "px");
  }
} finally {
  await browser.close();
}
