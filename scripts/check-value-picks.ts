import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
const html = await readFile(
  new URL("../outputs/AI subscription value.html", import.meta.url),
  "utf8",
);
const { updated: indexUpdated } = JSON.parse(
  await readFile(new URL("../data/index.json", import.meta.url), "utf8"),
) as { updated: string };
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" },
);
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      colorScheme: width === 768 ? "light" : "dark",
      reducedMotion: "reduce",
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://value.invalid/**", (r) =>
      r.fulfill({ contentType: "text/html", body: html }),
    );
    const url = new URL(
      "http://value.invalid/compare/?showLevels=1&benchmark=atlas&x=turns&point=Claude+Pro",
    );
    ["Claude Pro", "ChatGPT Plus", "Google AI Pro"].forEach((name) => {
      url.searchParams.append("plans", name);
    });
    url.searchParams.set(
      "runs",
      JSON.stringify([["Claude Pro", "Opus 5.6", "Max"]]),
    );
    await page.goto(url.href);
    assert.equal(
      await page.locator(".value-pick-badge").count(),
      0,
      "limited quota estimates cannot earn a value-pick badge",
    );
    // Opus 5.6 trails on SWE-Atlas, so this fixture swaps in the Opus 5.5 run,
    // two points below Gemini 4 Neon's. Production data is unchanged.
    await page.evaluate(() => {
      const [run] = codingIndexRuns.get(frontierKey("Opus 5.5", "Max")) || [];
      if (!run) throw new Error("missing Opus 5.5 Max index run");
      codingIndexRuns.set(frontierKey("Opus 5.6", "Max"), [
        { ...run, model: "Claude Opus 5.6" },
      ]);
      // The matching 5.5 turn cost too: a 5.6 Max turn costs too much to lead.
      const turns = budgetBenchmarks.get(frontierKey("Opus 5.5", "Max"));
      const current = budgetBenchmarks.get(frontierKey("Opus 5.6", "Max"));
      if (!turns || !current) throw new Error("missing Opus Max turn cost");
      current.turnCost = turns.turnCost;
      renderChart();
    });
    assert.match(
      await page.locator(".value-evidence-note").innerText(),
      /About these usage estimates/,
    );
    await page.locator(".value-evidence-note summary").click();
    assert.match(
      await page.locator(".value-evidence-note").innerText(),
      /not precise enough/,
    );
    await page.locator('.rank-plan[data-score-plan="Claude Pro"]').click();
    await page.locator(".allowance-review summary").click();
    assert.match(
      await page.locator(".allowance-review").innerText(),
      new RegExp(
        indexUpdated +
          "[\\s\\S]*Sample date: 2026-12-24[\\s\\S]*Recorded level: not reported[\\s\\S]*Value ratio transferred",
      ),
    );
    assert.equal(
      await page.evaluate(
        () =>
          data.capacity.find((r) => r.id === "claude-pro-opus-5-6")
            ?.sampleEffort,
      ),
      null,
      "pooled Opus observations must not masquerade as a Max measurement",
    );
    // Explicitly documented fixture isolates the ranking interactions from the
    // live catalog's deliberately incomplete evidence. Production data is unchanged.
    await page.evaluate(() => {
      data.sharedPoolProjections = []; // isolate the fixed-quota interaction fixture
      data.subscriptionProjections = []; // isolate from live Priors value ratios
      for (const row of [...data.capacity, ...data.subscriptionProjections])
        row.evidence = { ...row.evidence, blockers: [], eligible: true };
      // Synthetic fixed pool keeps this UI fixture's 3.9× comparison stable;
      // the real mixed-effort Google sample must remain ineligible for a pick.
      Object.assign(data.capacity.find((r) => r.id === "p60")!, {
        low: 204,
        high: 204,
        fixedAllowance: true,
        sampleEfforts: null,
      });
      // Give this interaction fixture a synthetic, explicitly Max-only quota.
      // The real pooled Opus record has no single measured effort.
      Object.assign(
        data.capacity.find((r) => r.id === "claude-pro-opus-5-6")!,
        {
          low: 1200,
          high: 1200,
          sampleEffort: "Max",
          scenarioEffort: "Max",
        },
      );
      renderChart();
    });
    assert.equal(await page.locator(".value-pick-badge").count(), 1);
    assert.equal(
      await page.locator(".value-pick-badge").getAttribute("data-level-plan"),
      "Claude Pro",
    );
    assert.match(
      await page.locator(".value-insight").innerText(),
      /Claude Pro[\s\S]*2 score points[\s\S]*4\.3×[\s\S]*estimated turns per dollar versus Google AI Pro/,
    );
    assert.equal(
      await page.locator(".is-value-pick").count(),
      1,
      "one exact model/level is marked",
    );
    await page.locator(".value-insight summary").click();
    assert.match(
      await page.locator(".value-insight").innerText(),
      /within 3 score points[\s\S]*at least 10%[\s\S]*least favorable[\s\S]*not a measured overall ranking/,
    );
    await page.locator('.rank-plan[data-score-plan="Claude Pro"]').click();
    await page
      .locator('[data-effort-plan="Claude Pro"]')
      .selectOption("Medium");
    assert.match(
      await page.locator(".value-pick-badge").innerText(),
      /Opus 5.6 Max/,
      "badge names the actual winning configuration",
    );
    assert.equal(await page.locator(".variant-dot.is-value-pick").count(), 1);
    await page.locator(".value-pick-badge").focus();
    await page.keyboard.press("Enter");
    assert.equal(
      await page.locator('[data-effort-plan="Claude Pro"]').inputValue(),
      "Medium",
    );
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /Opus 5.6 · Max/,
    );
    await page.reload();
    assert.equal(
      await page.locator('[data-effort-plan="Claude Pro"]').inputValue(),
      "Medium",
    );
    await page.locator("#plotValue").selectOption("fee");
    assert.equal(
      await page
        .locator(".value-insight,.value-pick-badge,.is-value-pick")
        .count(),
      0,
      "fee alone is not subscription value",
    );
    if (width === 1440) {
      const rules = await page.evaluate(() => {
        const p = (
          name: string,
          score: number,
          low: number,
          high = low,
          price = 20,
          effort = "High",
        ) => ({
          plan: { name, price },
          model: name + " model",
          effort,
          score,
          low,
          high,
        });
        const pick = (points: ReturnType<typeof p>[], metric = "turns") =>
          valueRecommendation(points, metric)?.point.plan.name || null;
        return {
          nearTop: pick([
            p("Claude", 66, 530),
            p("Google", 68, 96),
            p("Fast but weak", 40, 10000),
          ]),
          normalizedFee: pick([
            p("Expensive", 68, 1000, 1000, 200),
            p("Affordable", 66, 200, 200, 20),
          ]),
          reversedCost: pick(
            [p("Cheap", 66, 0.1), p("Expensive", 68, 1)],
            "subscriptionCost",
          ),
          api: pick(
            [p("Cheap", 66, 0.1), p("Expensive", 68, 1)],
            "attemptCost",
          ),
          tied: pick([p("A", 66, 100), p("B", 68, 100)]),
          overlapping: pick([p("A", 66, 100, 200), p("B", 68, 90, 110)]),
          tinyLead: pick([p("A", 66, 105), p("B", 68, 100)]),
          qualityGap: pick([p("A", 64, 1000), p("B", 68, 100)]),
          onePlan: pick([p("A", 66, 500), p("A", 68, 100, 100, 20, "Max")]),
          invalid: pick([p("A", 66, NaN), p("B", 68, 100)]),
          unbounded: pick([p("A", 66, 100, Infinity), p("B", 68, 100)]),
          free: pick([p("A", 66, 500, 500, 0), p("B", 68, 100)]),
          perDollar: pick(
            [p("A", 66, 20, 20, 200), p("B", 68, 10, 10, 20)],
            "perDollar",
          ),
          unreviewed: reviewedValueRecommendation(
            [p("A", 66, 0.1), p("B", 68, 1)],
            "subscriptionCost",
          ).pick,
          apiIgnoresQuota: reviewedValueRecommendation(
            [p("A", 66, 0.1), p("B", 68, 1)],
            "attemptCost",
          ).pick?.point.plan.name,
          weakCompetitor: reviewedValueRecommendation(
            [
              { ...p("A", 66, 0.1), row: { evidence: { blockers: [] } } },
              p("B", 68, 1),
            ],
            "subscriptionCost",
          ).pick,
          crossEffort: reviewedValueRecommendation(
            [
              {
                ...p("A", 66, 0.1),
                row: {
                  evidence: { blockers: [] },
                  projectionBasis: "effort-transfer",
                },
              },
              { ...p("B", 68, 1), row: { evidence: { blockers: [] } } },
            ],
            "subscriptionCost",
          ).pick,
        };
      });
      assert.deepEqual(rules, {
        nearTop: "Claude",
        normalizedFee: "Affordable",
        reversedCost: "Cheap",
        api: "Cheap",
        tied: null,
        overlapping: null,
        tinyLead: null,
        qualityGap: null,
        onePlan: null,
        invalid: null,
        unbounded: null,
        free: null,
        perDollar: "A",
        unreviewed: null,
        apiIgnoresQuota: "A",
        weakCompetitor: null,
        crossEffort: null,
      });
    }
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "no mobile overflow",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Value pick verified at " +
        width +
        "px: exact configuration, disclosed rule, price normalization, updates and uncertainty.",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
