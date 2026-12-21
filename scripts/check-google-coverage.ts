import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { loadIndex } from "./data.ts";
import { sharedAllowanceProjections } from "./shared-allowances.ts";
const read = async (path: string) =>
  JSON.parse(
    await readFile(
      new URL("../data/" + path + ".json", import.meta.url),
      "utf8",
    ),
  );
const data = await loadIndex(),
  rules = (await read(
    "shared-allowances",
  )) as import("./data-types.ts").SharedAllowanceRule[],
  audit = await read("imports/google-model-audit-2026-12-06");
assert.equal(audit.decisions.length, 21);
assert.equal(
  new Set(
    audit.decisions.map(
      (r: { plan: string; model: string }) => r.plan + "/" + r.model,
    ),
  ).size,
  21,
);
const googleRules = rules.filter((rule) =>
  rule.id.startsWith("google-gemini:"),
);
const grokComposerRules = rules.filter((rule) =>
  rule.id.startsWith("grok-composer:"),
);
assert.equal(googleRules.length, 3);
assert.equal(grokComposerRules.length, 7);
assert.equal(data.sharedPoolProjections.length, 16);
assert.equal(
  data.capacity.filter((r) => "projectionBasis" in r).length,
  0,
  "projections never become independent measurements",
);
for (const rule of googleRules) {
  const anchor = data.capacity.find((r) => r.id === rule.anchorId)!;
  assert.deepEqual(rule.models, [
    "Gemini Helium",
    "Gemini 4 Hydrogen",
    "Gemini 4 Carbon",
  ]);
  const plan = data.catalog.find((p) => p.name === rule.plan)!;
  assert.deepEqual(plan.modelAccess!.unavailable, [
    "Gemini 4 Argon",
    "Gemini 3.8 Flash",
  ]);
  for (const row of data.sharedPoolProjections.filter(
    (r) => r.poolId === rule.id,
  )) {
    assert.equal(row.low, anchor.low);
    assert.equal(row.high, anchor.high);
    assert.equal(row.source, anchor.source);
    assert.equal(row.plan, anchor.plan);
    assert.equal(row.sampleEffort, null);
    assert.equal(row.fixedAllowance, false);
    assert.equal(row.evidence.eligible, false);
    assert.equal(row.method, anchor.method);
    assert.equal(row.poolAssumption, rule.assumption);
    assert(
      row.evidence.blockers.includes("Allowance transferred across models"),
    );
  }
}
for (const rule of grokComposerRules) {
  const anchor = data.capacity.find((r) => r.id === rule.anchorId)!;
  assert.deepEqual(rule.models, ["Composer 2.5"]);
  assert.equal(rule.anchorModel, "Grok 4.7");
  const plan = data.catalog.find((p) => p.name === rule.plan)!;
  assert(plan.modelAccess!.included.includes("Composer 2.5"));
  assert(plan.modelAccess!.included.includes("Grok 4.7"));
  for (const row of data.sharedPoolProjections.filter(
    (r) => r.poolId === rule.id,
  )) {
    assert.equal(row.workloadModel, "Composer 2.5");
    assert.equal(row.low, anchor.low);
    assert.equal(row.high, anchor.high);
    assert.equal(row.anchorModel, "Grok 4.7");
    assert.equal(row.method, anchor.method);
    assert.equal(row.poolAssumption, rule.assumption);
    assert.equal(row.evidence.eligible, false);
  }
}
const googleRule = googleRules[0];
for (const patch of [
  { anchorId: "p61" },
  { plan: "Claude Ultra" },
  { models: ["Gemini 4 Argon"] },
  { models: ["Gemini 4 Hydrogen", "Gemini 4 Hydrogen"] },
  { methodSource: "http://invalid.test" },
]) {
  assert.throws(() =>
    sharedAllowanceProjections(
      [{ ...googleRule, ...patch }],
      data.capacity,
      data.catalog,
      data.updated,
    ),
  );
}
for (const patch of [
  { historicalSnapshot: true },
  { alternativeTo: "other" },
  { inactiveAsOf: true },
  { taskCostComparable: false },
  { high: Infinity },
  { projectionBasis: "shared-pool" },
]) {
  const capacity = data.capacity.map((r) =>
    r.id === googleRule.anchorId ? { ...r, ...patch } : r,
  );
  assert.throws(() =>
    sharedAllowanceProjections(
      [googleRule],
      capacity,
      data.catalog,
      data.updated,
    ),
  );
}
assert(data.capacity.find((r) => r.id === "p61")!.historicalSnapshot);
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
    await page.route("http://google-audit.invalid/**", (r) =>
      r.fulfill({ contentType: "text/html", body: html }),
    );
    const ultraURL =
      "http://google-audit.invalid/compare/?showLevels=1&benchmark=frontier&plans=Google+AI+Ultra+20%C3%97";
    const plotted = () =>
      page.evaluate(() =>
        plottedScorePoints.map((p) => ({
          model: p.model,
          effort: p.effort,
          low: p.low,
          api: p.apiTaskCost,
          allowance: p.usedAllowance![0],
          projection: p.row.projectionBasis,
          blockers: pointEvidenceBlockers(p),
        })),
      );
    // Carbon and Hydrogen plot their levels only once a plan's run selects them.
    const pinned = async (model: string) => {
      await page.goto(
        ultraURL +
          "&runs=" +
          encodeURIComponent(
            JSON.stringify([["Google AI Ultra 20×", model, ""]]),
          ),
      );
      return plotted();
    };
    const hydrogen = await pinned("Gemini 4 Hydrogen");
    const carbonPoints = await pinned("Gemini 4 Carbon");
    await page.goto(ultraURL);
    const points = await plotted();
    assert.equal(points.length, 9);
    assert(
      !points.some((p) => /Carbon|Hydrogen/.test(p.model)),
      "legacy Gemini lines stay off unless selected",
    );
    for (const model of [
      "Gemini Helium",
      "Gemini 4 Hydrogen",
      "Gemini 4 Carbon",
    ]) {
      const source =
        model === "Gemini 4 Hydrogen"
          ? hydrogen
          : model === "Gemini 4 Carbon"
            ? carbonPoints
            : points;
      const targets = source.filter((p) => p.model === model);
      assert.equal(
        targets.length,
        { "Gemini Helium": 5, "Gemini 4 Hydrogen": 4, "Gemini 4 Carbon": 3 }[
          model
        ],
      );
      // Hydrogen and Carbon have their own measured MyPriors ratios; Helium
      // has none, so it keeps the same-plan Neon shared-pool projection.
      const ownRatio = { "Gemini 4 Hydrogen": 52, "Gemini 4 Carbon": 17 }[
        model
      ];
      for (const p of targets) {
        assert.equal(
          p.projection,
          ownRatio ? "subscription-value-ratio" : "shared-pool",
        );
        assert.equal(
          p.api,
          data.benchmarkCosts.find(
            (r) => r.model === model && r.effort === p.effort,
          )!.fcTask,
          "benchmark cost belongs to the plotted model/level",
        );
        assert.equal(
          p.allowance,
          ownRatio ? 199.99 * ownRatio : (683.172576 / 0.39) * 4,
        );
        assert(
          Math.abs(p.low - (199.99 * p.api!) / p.allowance) < 1e-9,
          "use this model/level API cost against its allowance",
        );
        if (!ownRatio)
          assert(p.blockers.includes("Allowance transferred across models"));
      }
    }
    const neon = page.locator(
      '.point-toggle[data-level-model="Gemini 4 Neon"]',
    );
    // Helium is the one Gemini model still costed from Neon's shared pool.
    const helium = page.locator(
      '.point-toggle[data-level-model="Gemini Helium"][data-level="Xhigh"]',
    );
    await helium.focus();
    await page.keyboard.press("Enter");
    assert.match(
      await page.locator("#scoreHighlights").innerText(),
      /Cost estimated from Gemini 4 Neon/,
    );
    await page
      .locator("#scoreReadout .selected-calculation > summary")
      .first()
      .click();
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /Shared-quota estimate[\s\S]*equal quota consumption per API dollar/,
    );
    assert.equal(
      await page
        .locator(
          '#scoreReadout a[href="https://antigravity.google/docs/plans/"]',
        )
        .count(),
      1,
    );
    await page.screenshot({
      path: "outputs/google-chart-" + width + ".png",
      fullPage: true,
    });
    await page.reload();
    assert.equal(await helium.getAttribute("aria-pressed"), "true");
    await page.locator("#scoreOptions > summary").click();
    await page.locator("#allowEffortEstimates").uncheck();
    assert.equal(
      await page
        .locator('.point-toggle[data-level-model="Gemini Helium"]')
        .count(),
      0,
      "mixed samples and shared-model projections require estimates",
    );
    assert(
      (await page.locator(".point-toggle").count()) > 0,
      "Neon's sourced value-ratio is modeled across efforts",
    );
    assert(
      await page.evaluate(() =>
        comparisonModels(planByName.get("Google AI Ultra 20×")!).includes(
          "Gemini 4 Carbon",
        ),
      ),
      "disabling estimates does not erase model access",
    );
    await page.locator("#plotValue").selectOption("attemptCost");
    assert((await neon.count()) > 0, "measured API costs remain available");
    const ultraApiModels = await page.evaluate(() => [
      ...new Set(plottedScorePoints.map((p) => p.model)),
    ]);
    assert(
      ultraApiModels.every((model) => /^Gemini\b/.test(model)),
      "Google AI Ultra API-cost points are Gemini only",
    );
    assert(
      !ultraApiModels.some((model) => /Opus|Sonnet|Claude/.test(model)),
      "Google AI Ultra does not plot Claude models on API cost",
    );
    assert.equal(
      await page
        .locator('[data-model-plan="Google AI Ultra 20×"] option')
        .filter({ hasText: /Opus|Sonnet/ })
        .count(),
      0,
      "Ultra model picker has no Claude options",
    );
    assert(
      await page.evaluate(
        () =>
          !comparisonModels(planByName.get("Google AI Ultra 20×")!).some((m) =>
            /Argon|3\.8 Flash/.test(m),
          ),
      ),
    );
    // Paid Pro includes Carbon; no old Flash pool or Claude cross-pool reuse.
    await page.goto(
      "http://google-audit.invalid/compare/?benchmark=frontier&plans=Google+AI+Pro",
    );
    assert(
      await page.evaluate(() =>
        comparisonModels(planByName.get("Google AI Pro")!).includes(
          "Gemini 4 Carbon",
        ),
      ),
    );
    assert(
      await page.evaluate(
        () =>
          !comparisonCandidates(planByName.get("Google AI Pro")!).some(
            (r) => r.id === "p61",
          ),
      ),
    );
    assert.equal(
      await page.locator('.point-toggle[data-level-model="Opus 5.5"]').count(),
      0,
    );
    const googlePlans = [
      "Google AI Pro",
      "Google AI Ultra 5×",
      "Google AI Ultra 20×",
    ];
    const googleModels = await page.evaluate((names: string[]) => {
      const maker = (model: string) =>
        data.models.find(
          (row) => frontierKey(row.name, "") === frontierKey(model, ""),
        )?.provider;
      return Object.fromEntries(
        names.map((name) => {
          const plan = planByName.get(name)!;
          const models = comparisonModels(plan);
          return [
            name,
            {
              models,
              makers: models.map(maker),
              listedClaude: ["Opus 5.5", "Sonnet 5.5"].filter((model) =>
                planListsModel(plan, model),
              ),
            },
          ];
        }),
      );
    }, googlePlans);
    for (const name of googlePlans) {
      const row = googleModels[name]!;
      assert.deepEqual(
        [...new Set(row.makers)],
        ["Google"],
        name + " comparison models are Google-made",
      );
      assert(
        !row.models.some((model) => /Opus|Sonnet|Claude/.test(model)),
        name + " does not compare Claude models",
      );
      assert.deepEqual(
        row.listedClaude,
        ["Opus 5.5", "Sonnet 5.5"],
        name + " still catalogues Antigravity Claude access",
      );
    }
    await page.locator("#plotValue").selectOption("attemptCost");
    const apiModels = await page.evaluate(() => [
      ...new Set(plottedScorePoints.map((p) => p.model)),
    ]);
    assert(
      apiModels.every((model) => /^Gemini\b/.test(model)),
      "API-cost points for Google AI Pro are Gemini only",
    );
    assert(!apiModels.some((model) => /Opus|Sonnet/.test(model)));
    await page.locator("#plotValue").selectOption("value");
    assert.equal(await page.locator(".monthly-value-row").count(), 1);
    assert.doesNotMatch(
      await page.locator(".comparison-table").innerText(),
      /Gemini models share one quota|Shared Gemini quota|Model restrictions/,
    );
    assert.equal(await page.locator(".monthly-value-limit").count(), 0);
    const select = page.locator('[data-monthly-plan="Google AI Pro"]');
    assert.equal(
      await select.locator("option").count(),
      4,
      "one alternative scenario per current Gemini model",
    );
    await select.selectOption("shared:p60:Gemini Helium");
    assert.match(
      await page.locator(".monthly-value-measure strong").innerText(),
      /342/,
    );
    assert.equal(
      await page.locator(".monthly-value-segment").count(),
      1,
      "the pool is not multiplied by four models",
    );
    await page.locator(".monthly-value-evidence summary").first().click();
    assert.match(
      await page.locator(".monthly-value-evidence").innerText(),
      /leaves less for the others/,
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "no mobile overflow at " + width,
    );
    await page.screenshot({
      path: "outputs/google-audit-" + width + ".png",
      fullPage: true,
    });
    await page.evaluate(() => {
      $("planSearch").value = "Google AI Ultra 20";
      showGuideRoute("workloadRankings");
      renderBudgetExplorer();
    });
    const hydrogenBudget = page
      .locator("#budgetExplorerRows tr")
      .filter({ hasText: "Gemini 4 Hydrogen" })
      .first();
    await hydrogenBudget.waitFor();
    await hydrogenBudget.locator("details.inline > summary").click();
    assert.match(
      await hydrogenBudget.locator("details.inline").innerText(),
      /equal quota consumption per API dollar[\s\S]*leaves less for the others/,
      "Budget Explorer shared-pool disclosure includes the pool assumption",
    );
    await page.evaluate(() => showGuideRoute("plans"));
    await page.locator("#planSearch").fill("Google AI");
    const googleCatalog = page.locator("#planBody");
    assert.doesNotMatch(
      await googleCatalog.innerText(),
      /share one quota|Shared Gemini quota/,
    );
    assert.match(
      await googleCatalog
        .locator("tr")
        .filter({ hasText: "Google AI Ultra 20×" })
        .locator(".catalog-value")
        .innerText(),
      /estimated from Gemini 4 Neon/,
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Google audit: 21 access decisions, nine shared-quota projections, exclusions, sources, strict mode and mobile checks passed.",
  );
} finally {
  await browser.close();
}
