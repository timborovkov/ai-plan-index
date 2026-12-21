import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const html = await readFile(
  new URL("../outputs/AI subscription value.html", import.meta.url),
  "utf8",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
});
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: width === 1440 ? "light" : "dark",
    });
    page.setDefaultTimeout(7000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://turn-cost.invalid/**", (route) =>
      route.fulfill({ contentType: "text/html", body: html }),
    );
    await page.goto(
      "http://turn-cost.invalid/compare/?showLevels=1&benchmark=intelligence&x=turnCost",
    );
    assert.equal(await page.locator("#plotValue").inputValue(), "turnCost");
    assert.match(
      await page.locator("#plotValue option:checked").innerText(),
      /^Estimated subscription cost per T3 turn$/,
    );
    assert.match(
      await page.locator("#scoreFigureTitle").innerText(),
      /T3 turn cost/,
    );
    assert.match(
      await page.locator(".score-plot > .score-x-title").innerText(),
      /T3 turn.*log scale.*lower cost/,
    );
    assert.match(
      await page
        .locator('#plotValue option[value="subscriptionCost"]')
        .innerText(),
      /Subscription cost per benchmark task/,
    );
    const audit = await page.evaluate(() => {
      const point = plottedScorePoints.find(
        (p) => p.model === "GPT-6.3 Astra" && p.effort === "High",
      )!;
      const item = budgetScenario(point.row, point.effort);
      const turns = plotAmounts(
        item,
        "intelligence",
        "turns",
        point.plan.price,
      )!;
      const cost = plotAmounts(
        item,
        "intelligence",
        "turnCost",
        point.plan.price,
      )!;
      const terminal = plotAmounts(
        item,
        "terminal",
        "turnCost",
        point.plan.price,
      );
      const benchmarkCost = plotAmounts(
        item,
        "intelligence",
        "subscriptionCost",
        point.plan.price,
      );
      const originalShare = share;
      share = originalShare / 2;
      const halfUse = plotAmounts(
        item,
        "intelligence",
        "turnCost",
        point.plan.price,
      );
      share = originalShare;
      const noBenchmarkCost = {
        ...item,
        benchmark: { ...item.benchmark!, aaTask: null },
      };
      const noTurnCost = {
        ...item,
        benchmark: { ...item.benchmark!, turnCost: null },
      };
      return {
        price: point.plan.price,
        turns,
        cost,
        terminal,
        benchmarkCost,
        halfUse,
        withoutBenchmarkCost: plotAmounts(
          noBenchmarkCost,
          "intelligence",
          "turnCost",
          point.plan.price,
        ),
        withoutTurnCost: plotAmounts(
          noTurnCost,
          "intelligence",
          "turnCost",
          point.plan.price,
        ),
        free: plotAmounts(item, "intelligence", "turnCost", 0),
        infinitePrice: plotAmounts(item, "intelligence", "turnCost", Infinity),
        range: plotAmounts(
          {
            ...item,
            row: { ...item.row, low: 1000, high: 2000, fixedAllowance: true },
          },
          "intelligence",
          "turnCost",
          200,
        ),
        t3ApiCost: item.benchmark!.turnCost,
        orientation: plottedScorePoints.every((p) =>
          plottedScorePoints.every(
            (q) =>
              p.low !== p.high ||
              q.low !== q.high ||
              p.low >= q.low ||
              p.x! > q.x!,
          ),
        ),
      };
    });
    assert(Math.abs(audit.cost[0] * audit.turns[1] - audit.price) < 1e-8);
    assert(Math.abs(audit.cost[1] * audit.turns[0] - audit.price) < 1e-8);
    assert.deepEqual(
      audit.terminal,
      audit.cost,
      "score benchmark does not alter T3 cost",
    );
    assert.deepEqual(
      audit.withoutBenchmarkCost,
      audit.cost,
      "T3 cost needs no benchmark cost",
    );
    assert.notDeepEqual(audit.benchmarkCost, audit.cost);
    assert.deepEqual(
      audit.halfUse,
      audit.cost.map((n) => n * 2),
    );
    assert.equal(
      audit.withoutTurnCost,
      null,
      "never substitute benchmark cost for missing T3 data",
    );
    assert.equal(audit.free, null);
    assert.equal(audit.infinitePrice, null);
    assert(Math.abs(audit.range![0] - (200 * audit.t3ApiCost!) / 2000) < 1e-10);
    assert(Math.abs(audit.range![1] - (200 * audit.t3ApiCost!) / 1000) < 1e-10);
    assert(audit.orientation, "cheaper costs appear further right");
    const astra = (effort: string) =>
      page
        .locator(".score-area button[data-point-key]")
        .filter({ hasText: "GPT-6.3 Astra " + effort });
    await astra("High").focus();
    await page.keyboard.press("Enter");
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /subscription \/ T3 turn/,
    );
    await page.locator("#scoreReadout summary").first().click();
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /estimated T3 turns\/month.*per T3 turn/,
    );
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /8,723,533 turns \/ 91,491 users · 2026-12-13 to 2026-12-19/,
      "comparison details cite the measured T3 sample",
    );
    assert.doesNotMatch(
      await page.locator("#scoreReadout").innerText(),
      /GPT-6\.2 Astra T3 value/,
      "measured T3 costs are not labeled as copied 6.2 values",
    );
    await page.locator(".plot-method > summary").click();
    assert.equal(
      (await page.locator("#t3ProvisionalNote").innerText()).trim(),
      "",
      "measured T3 sample is not marked provisional",
    );
    assert(
      (await page.locator('#scoreReadout a[href*="t3"]').count()) > 0,
      "T3 source is accessible",
    );
    await astra("Medium").focus();
    await page.keyboard.press("Enter");
    const pair = await page.locator("#scorePairComparison").innerText();
    assert.match(pair, /per T3 turn/);
    assert.doesNotMatch(pair, /Unavailable/);
    const expectedRatio = await page.evaluate(() => {
      const points = ["High", "Medium"].map(
        (effort) =>
          plottedScorePoints.find(
            (p) => p.model === "GPT-6.3 Astra" && p.effort === effort,
          )!,
      );
      return (
        Math.round((1 - points[1].low / points[0].low) * 100) + "% cheaper"
      );
    });
    assert(
      pair.includes(expectedRatio),
      "pair ratio uses unrounded T3 subscription costs",
    );
    await page.reload();
    assert.equal(await page.locator("#plotValue").inputValue(), "turnCost");
    assert.equal(await page.locator("#scorePairComparison").innerText(), pair);
    await page.locator("#plotBenchmark").selectOption("terminal");
    const pointCost = await page.evaluate(() => {
      const p = plottedScorePoints.find(
        (p) => p.model === "GPT-6.3 Astra" && p.effort === "High",
      )!;
      return [p.low, p.high];
    });
    assert.deepEqual(pointCost, audit.cost);
    await page.locator("#plotValue").selectOption("turns");
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /per T3 turn/,
    );
    await page.locator("#plotValue").selectOption("subscriptionCost");
    assert.match(
      await page.locator("#scoreFigureTitle").innerText(),
      /benchmark task cost/,
    );
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /cheaper per benchmark task/,
    );
    await page.locator("#plotValue").selectOption("turnCost");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `no page overflow at ${width}px`,
    );
    await page.screenshot({
      path: `/tmp/turn-cost-${width}.png`,
      fullPage: true,
    });
    await page.goto(
      // Pin the Kimi run: with nothing paired, the default level would follow
      // whichever model has a run nearest the common effort.
      "http://turn-cost.invalid/compare/?showLevels=1&benchmark=intelligence&x=turns&plans=OpenCode+Go+Plus&runs=" +
        encodeURIComponent(
          JSON.stringify([["OpenCode Go Plus", "Kimi K3.1 Pro", "Max"]]),
        ),
    );
    const openCode = page.locator('[data-editor-plan="OpenCode Go Plus"]');
    assert.match(await openCode.innerText(), /T3 turns unavailable/);
    assert.match(
      await openCode.locator(".rank-known-allowance").innerText(),
      /Published model cap: \$120\/mo at OpenCode rates.*Shared pool/s,
    );
    assert.equal(
      await openCode.locator(".rank-known-allowance a").getAttribute("href"),
      "https://opencode.ai/console/go",
    );
    assert.equal(
      await page
        .locator('.point-toggle[data-level-model="Kimi K3.1 Pro"]')
        .count(),
      0,
      "a published cap does not invent a missing T3 conversion",
    );
    assert.equal(
      await page
        .locator('.point-toggle[data-level-model="GPT-6 Luna"]')
        .count(),
      0,
      "small model lines stay off unless a plan's run selects them",
    );
    assert(
      (await page
        .locator('.point-toggle[data-level-model="GLM 5.4"]')
        .count()) > 0,
      "new exact-effort T3 samples reach OpenCode's chart",
    );
    await openCode.locator(".rank-plan").click();
    assert.match(await openCode.innerText(), /No T3 turn-cost sample/);
    await page.locator("#plotValue").selectOption("turnCost");
    assert.match(await openCode.innerText(), /T3 turn cost unavailable/);
    assert.match(await openCode.innerText(), /Published model cap: \$120\/mo/);
    await page.locator("#plotValue").selectOption("fee");
    assert.match(
      await openCode.locator(".rank-value").innerText(),
      /\$40\/mo\s+\$40/,
    );
    assert.doesNotMatch(
      await openCode.locator(".rank-value").innerText(),
      /not estimated|unavailable/,
    );
    await page.locator("#plotValue").selectOption("subscriptionCost");
    assert.doesNotMatch(
      await openCode.locator(".rank-value").innerText(),
      /not estimated|unavailable/,
      "known benchmark cost and allowance calculate a cost without a matching score",
    );
    assert.equal(
      await page
        .locator('.point-toggle[data-level-model="Kimi K3.1 Pro"]')
        .count(),
      0,
      "calculating the horizontal value does not invent a score",
    );
    await page.goto(
      "http://turn-cost.invalid/compare/?showLevels=1&benchmark=intelligence51&x=turnCost&plans=Claude+Pro",
    );
    for (const level of ["Low", "Medium", "High", "Xhigh", "Max"]) {
      assert.equal(
        await page
          .locator(
            `.point-toggle[data-level-model="Sonnet 5.6"][data-level="${level}"]`,
          )
          .count(),
        1,
        `Sonnet ${level} can be compared using its own T3 sample`,
      );
    }
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "known allowance fits on mobile",
    );
    assert.deepEqual(errors, []);
    for (const plan of ["ChatGPT Plus", "ChatGPT Pro 100"]) {
      await page.goto(
        "http://turn-cost.invalid/compare/?showLevels=1&benchmark=intelligence&x=turnCost&allowEffortEstimates=0&plans=" +
          encodeURIComponent(plan) +
          "&runs=" +
          encodeURIComponent(JSON.stringify([[plan, "GPT-6.3 Astra", "High"]])),
      );
      assert(
        await page.evaluate(
          (name) =>
            comparisonModels(planByName.get(name)!).includes("GPT-6.3 Astra"),
          plan,
        ),
        plan + " still lists GPT-6.3 Astra without estimates",
      );
      assert.equal(
        await page.evaluate(
          () =>
            plottedScorePoints.filter((p) => p.model === "GPT-6.3 Astra")
              .length,
        ),
        0,
        plan + " does not plot a GPT-6.3 Astra cost without estimates",
      );
      assert.match(
        await page
          .locator('[data-editor-plan="' + plan + '"] .rank-value')
          .innerText(),
        /unavailable|not estimated/i,
        plan + " shows GPT-6.3 Astra as unestimated without estimates",
      );
      assert.doesNotMatch(await page.locator("body").innerText(), /\bNaN\b/);
    }
    await page.goto(
      "http://turn-cost.invalid/compare/?showLevels=1&benchmark=intelligence&x=turnCost&allowEffortEstimates=0&plans=ChatGPT+Pro+200&runs=" +
        encodeURIComponent(
          JSON.stringify([["ChatGPT Pro 200", "GPT-6.2 Sol", "High"]]),
        ),
    );
    assert(
      await page.evaluate(() =>
        plottedScorePoints.some((p) => p.model === "GPT-6.2 Sol"),
      ),
      "sourced Sol value-ratio remains with estimates off",
    );
    await page.goto(
      "http://turn-cost.invalid/compare/?showLevels=1&benchmark=intelligence&x=turnCost&allowEffortEstimates=0&plans=ChatGPT+Pro+200&runs=" +
        encodeURIComponent(
          JSON.stringify([["ChatGPT Pro 200", "GPT-6.3 Astra", "High"]]),
        ),
    );
    assert(
      await page.evaluate(() =>
        plottedScorePoints.some((p) => p.model === "GPT-6.3 Astra"),
      ),
      "measured GPT-6.3 Astra Pro 200 ratio remains with estimates off",
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "T3 subscription costs: arithmetic, sources, missing data, selection, shared state and mobile passed",
  );
} finally {
  await browser.close();
}
