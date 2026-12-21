import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
const html = await readFile(
  new URL("../outputs/AI subscription value.html", import.meta.url),
  "utf8",
);
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.CHROME_CHANNEL || "chrome" },
);
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: "dark",
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://coverage.invalid/**", (route) =>
      route.fulfill({ body: html, contentType: "text/html" }),
    );
    const url = new URL(
      "http://coverage.invalid/compare/?showLevels=1&benchmark=frontier&x=attemptCost",
    );
    for (const plan of [
      "Claude Pro",
      "Google AI Pro",
      "Muse Code Power",
      "MiniMax M Plan Go",
    ])
      url.searchParams.append("plans", plan);
    await page.goto(url.href);
    const access = await page.evaluate(() =>
      Object.fromEntries(
        [
          "Claude Pro",
          "Google AI Pro",
          "MiniMax M Plan Go",
          "Qwen Token Plan Lite",
        ].map((name) => [name, comparisonModels(planByName.get(name)!)]),
      ),
    );
    assert(access["Claude Pro"].includes("Sonnet 5.6"));
    assert(access["Claude Pro"].includes("Haiku 5.5"));
    assert(
      !access["Claude Pro"].includes("Fable 5.2"),
      "separately billed Fable is not included Pro usage",
    );
    assert(
      access["Google AI Pro"].includes("Gemini 4 Hydrogen"),
      "inherited model access is explicit",
    );
    assert(
      !access["Google AI Pro"].some((model) =>
        /Opus|Sonnet|Claude/.test(model),
      ),
      "Google AI Pro does not compare partner Claude models",
    );
    assert(access["MiniMax M Plan Go"].includes("MiniMax M4"));
    assert(access["Qwen Token Plan Lite"].includes("GLM 5.4"));
    const point = (model: string) =>
      page
        .locator(".score-area button[data-point-key]")
        .filter({ hasText: model });
    // The same benchmark has identical API coordinates through both plans.
    // Tap the visible mark so the chart's nearest-point handler resolves it;
    // requiring one covered DOM button to receive the pointer is artificial.
    const sonnetMark = page.locator(
      '.point-toggle[data-level-plan="Claude Pro"][data-level-model="Sonnet 5.6"][data-level="High"]',
    );
    await sonnetMark.scrollIntoViewIfNeeded();
    const mark = await sonnetMark.boundingBox();
    assert(mark);
    await page.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2);
    assert.match(
      await page.locator("#scoreHighlights").innerText(),
      /Reported API cost/,
    );
    await point("Muse Wonder High").click();
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /(Trade-off|wins|scores higher|No difference|Same score)/,
    );
    await page.locator("#plotValue").selectOption("subscriptionCost");
    assert.equal(
      await point("Sonnet 5.6 High").count(),
      1,
      "Sonnet plots from its own Priors ratio, not an Opus allowance",
    );
    await page.locator(".variant-coverage > summary").click();
    const sonnet = page
      .locator(".variant-coverage-row")
      .filter({ has: page.locator("strong", { hasText: "Sonnet 5.6" }) })
      .first();
    assert.doesNotMatch(
      await sonnet.innerText(),
      /Subscription allowance unknown/,
    );
    const wonder = page
      .locator(".variant-coverage-row")
      .filter({ has: page.locator("strong", { hasText: "Muse Wonder Full" }) });
    assert.match(await wonder.innerText(), /API task cost unavailable/);
    assert.match(await wonder.innerText(), /Subscription allowance unknown/);
    assert.doesNotMatch(
      await wonder.innerText(),
      /Score not indexed/,
      "Wonder Full score is indexed even without costs",
    );
    await page.locator("#plotBenchmark").selectOption("ramp");
    await page.locator(".variant-coverage > summary").click();
    const minimax = page
      .locator(".variant-coverage-row")
      .filter({ has: page.locator("strong", { hasText: "MiniMax M4" }) })
      .first();
    assert.match(
      await minimax.innerText(),
      /Score not indexed/,
      "missing benchmark is distinct from missing allowance",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "coverage works without horizontal overflow",
    );
    await page.locator("#plotBenchmark").selectOption("frontier");
    await page.locator("#plotValue").selectOption("fee");
    assert.equal(
      await point("Muse Wonder Full Max").count(),
      1,
      "score remains visible on fee axis",
    );
    await point("Muse Wonder Full Max").click();
    assert.match(
      await page.locator("#scoreHighlights").innerText(),
      /Published monthly fee/,
    );
    if (width === 390)
      await page
        .locator("#scoreFigure")
        .screenshot({ path: "outputs/coverage-mobile.png" });
    if (width === 1440) {
      const audit = await page.evaluate(() => ({
        updated: data.updated,
        plans: data.catalog.map((plan) => ({
          plan: plan.name,
          benchmarks: Object.fromEntries(
            Object.keys(plotEvaluations).map((evaluation) => {
              const results = comparisonModels(plan).flatMap((model) =>
                modelEfforts(plan, model).map((effort) => {
                  const candidates = scoreCandidates(plan, {
                    model,
                    effort,
                  }).rows.map((row) => budgetScenario(row, effort));
                  const best = (metric: string) =>
                    candidates
                      .map((item) => ({
                        item,
                        gaps: comparisonGaps(plan, item, evaluation, metric),
                      }))
                      .sort((a, b) => a.gaps.length - b.gaps.length)[0];
                  const sub = best("subscriptionCost"),
                    api = best("attemptCost");
                  return {
                    model,
                    effort,
                    score: candidates.some((item) =>
                      Number.isFinite(plotScore(item, evaluation).score),
                    ),
                    apiPlottable: !!api && !api.gaps.length,
                    subscriptionPlottable: !!sub && !sub.gaps.length,
                    gaps: sub?.gaps || ["No matching record"],
                  };
                }),
              );
              return [
                evaluation,
                {
                  scores: results.filter((r) => r.score).length,
                  api: results.filter((r) => r.apiPlottable).length,
                  subscription: results.filter((r) => r.subscriptionPlottable)
                    .length,
                  results,
                },
              ];
            }),
          ),
        })),
      }));
      await writeFile(
        new URL("../outputs/data-coverage-audit.json", import.meta.url),
        JSON.stringify(audit, null, 2) + "\n",
      );
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Coverage, evidence labels and mobile checks passed; outputs/data-coverage-audit.json updated.",
  );
} finally {
  await browser.close();
}
