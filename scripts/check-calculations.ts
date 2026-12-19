import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage();
  const html = await readFile(
    new URL("../outputs/AI subscription value.html", import.meta.url),
    "utf8",
  );
  await page.route("http://calculations.invalid/**", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.goto(
    "http://calculations.invalid/compare/?benchmark=intelligence&x=turns",
  );
  const report = await page.evaluate(() => {
    const failures: unknown[] = [];
    let calculations = 0;
    const plans = [];
    const metrics = [
      "turns",
      "turnCost",
      "subscriptionCost",
      "attemptCost",
      "tasks",
      "perDollar",
      "value",
      "fee",
    ];
    const originalShare = share;
    // Check both full and partial use, including every allowance candidate,
    // rather than just the automatically selected model for a plan.
    for (const use of [1, 0.5]) {
      share = use;
      for (const plan of data.catalog) {
        const rows = [];
        for (const model of comparisonModels(plan)) {
          for (const effort of modelEfforts(plan, model)) {
            const candidates = scoreCandidates(plan, { model, effort }).rows;
            const available = new Set<string>();
            for (const row of candidates) {
              const item = budgetScenario(row, effort);
              const price = plan.metered ? null : plan.price;
              const allowance = item.row;
              const matched = allowanceMatches(allowance, effort);
              const comparable = allowance.taskCostComparable !== false;
              const turnCost = item.benchmark?.turnCost;
              const turnValue =
                finite(allowance.low) && finite(allowance.high)
                  ? [allowance.low * use, allowance.high * use]
                  : null;
              const canTurn =
                (matched || allowance.turnProjectionBasis === "token-mix") &&
                comparable &&
                !allowance.metered &&
                turnValue &&
                positive(turnValue[1]) &&
                positive(turnCost);
              for (const evaluation of Object.keys(plotEvaluations)) {
                const { score, cost } = plotScore(item, evaluation);
                const value = item.value;
                const canTask =
                  matched && comparable && value && positive(cost);
                const weight = [
                  "intelligence",
                  "intelligence51",
                  "codingIndex",
                ].includes(evaluation)
                  ? 1
                  : finite(score)
                    ? score / 100
                    : null;
                for (const metric of metrics) {
                  let expected: number[] | null = null;
                  if (metric === "fee" && finite(price))
                    expected = [price, price];
                  if (metric === "value") expected = value;
                  if (metric === "attemptCost" && positive(cost))
                    expected = [cost!, cost!];
                  if (metric === "turns" && canTurn)
                    expected = turnValue!.map((v) => v / turnCost!);
                  if (
                    metric === "turnCost" &&
                    canTurn &&
                    positive(price) &&
                    turnValue!.every((v) => v > 0)
                  )
                    expected = [...turnValue!]
                      .reverse()
                      .map((v) => (price! * turnCost!) / v);
                  if (
                    metric === "subscriptionCost" &&
                    canTask &&
                    positive(price) &&
                    value!.every((v) => v > 0)
                  )
                    expected = [...value!]
                      .reverse()
                      .map((v) => (price! * cost!) / v);
                  if (
                    (metric === "tasks" || metric === "perDollar") &&
                    canTask &&
                    weight !== null &&
                    (metric === "tasks" || positive(price))
                  )
                    expected = value!.map(
                      (v) =>
                        (v * weight) /
                        cost! /
                        (metric === "perDollar" ? price! : 1),
                    );
                  const actual = plotAmounts(item, evaluation, metric, price);
                  if (expected?.some((v) => !Number.isFinite(v)))
                    expected = null;
                  if (
                    !!actual !== !!expected ||
                    (actual &&
                      expected &&
                      actual.some(
                        (v, i) =>
                          Math.abs(v - expected![i]) >
                          Math.max(1, Math.abs(v)) * 1e-10,
                      ))
                  )
                    failures.push({
                      plan: plan.name,
                      model,
                      effort,
                      evaluation,
                      metric,
                      use,
                      actual,
                      expected,
                    });
                  if (actual) available.add(evaluation + "/" + metric);
                  calculations++;
                }
              }
            }
            rows.push({ model, effort, available: [...available] });
          }
        }
        if (use === 1) plans.push({ plan: plan.name, rows });
      }
    }
    share = originalShare;
    return { updated: data.updated, calculations, failures, plans };
  });
  assert.deepEqual(report.failures, []);
  const matchedEvidence = await page.evaluate(() => {
    $("allowEffortEstimates").checked = false;
    const failures: unknown[] = [];
    for (const row of [...data.capacity, ...data.subscriptionProjections]) {
      if (!row.provisional) continue;
      for (const effort of [
        "Low",
        "Medium",
        "High",
        "Xhigh",
        "Max",
        row.sampleEffort,
        null,
      ]) {
        if (allowanceMatches(row, effort || undefined))
          failures.push({
            plan: row.plan,
            model: row.workloadModel || row.model,
            effort,
            reason: "provisional row matched with estimates off",
          });
      }
      const plan = planByName.get(row.plan);
      const item = budgetScenario(row, row.sampleEffort || "High");
      for (const metric of [
        "turns",
        "turnCost",
        "subscriptionCost",
        "tasks",
        "perDollar",
      ]) {
        const actual = plotAmounts(
          item,
          "intelligence",
          metric,
          plan?.metered ? null : (plan?.price ?? null),
        );
        if (actual?.some((n) => !Number.isFinite(n)))
          failures.push({
            plan: row.plan,
            model: row.workloadModel || row.model,
            metric,
            actual,
            reason: "NaN with estimates off",
          });
        if (actual)
          failures.push({
            plan: row.plan,
            model: row.workloadModel || row.model,
            metric,
            actual,
            reason: "provisional row still plotted with estimates off",
          });
      }
    }
    const measuredRatio = data.subscriptionProjections.find(
      (row) =>
        !row.provisional &&
        row.projectionBasis === "subscription-value-ratio" &&
        (row.workloadModel === "GPT-6.2 Sol" || row.model === "GPT-6.2 Sol"),
    );
    if (!measuredRatio || !allowanceMatches(measuredRatio, "High"))
      failures.push({
        reason:
          "measured subscription-value-ratio must remain eligible with estimates off",
      });
    const previousValue = $("plotValue").value;
    $("plotValue").value = "value";
    const monthly = monthlyValueScenarios(planByName.get("ChatGPT Pro 200")!);
    if (!monthly.some((row) => row.label.includes("GPT-6.3 Astra")))
      failures.push({
        reason:
          "monthly-value must keep provisional GPT-6.3 Astra scenarios when estimates are off",
      });
    if ($("allowEffortEstimates").checked)
      failures.push({
        reason: "monthly-value must not flip the stored estimates preference",
      });
    const provisional = data.capacity.find((row) => row.provisional)!;
    if (allowanceMatches(provisional, provisional.sampleEffort))
      failures.push({
        reason:
          "monthly-value axis must not match provisional rows in the workload explorer",
      });
    if (budgetScenario(provisional, provisional.sampleEffort || "Low").tasks)
      failures.push({
        reason:
          "monthly-value axis must not enable provisional task estimates when estimates are off",
      });
    $("plotValue").value = previousValue;
    if (allowanceMatches(provisional, provisional.sampleEffort))
      failures.push({
        reason:
          "provisional rows must stay unmatched on a cost axis after leaving monthly-value",
      });
    return failures;
  });
  assert.deepEqual(matchedEvidence, []);
  await writeFile(
    new URL("../outputs/calculation-coverage-audit.json", import.meta.url),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    `Verified ${report.calculations} calculations across ${report.plans.length} plans, every available model/effort, all benchmarks and all eight metrics at full and half usage.`,
  );
  console.log(
    "Matched-evidence mode excludes provisional allowance and subscription-estimate rows.",
  );
  console.log(
    "Monthly API value keeps provisional scenarios while the hidden estimates preference stays off.",
  );
} finally {
  await browser.close();
}
