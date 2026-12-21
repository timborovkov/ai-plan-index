import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const html = await readFile(
  new URL("../outputs/AI subscription value.html", import.meta.url),
  "utf8",
);
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" },
);
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: width === 1440 ? "light" : "dark",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(10000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://explorer.invalid/**", (route) =>
      route.fulfill({ contentType: "text/html", body: html }),
    );
    await page.goto("http://explorer.invalid/compare/");
    assert.equal(await page.locator("#plotBenchmark").inputValue(), "frontier");
    assert.equal(
      await page.locator(".point-toggle").count(),
      4,
      "by default each plan plots its selected run only",
    );
    assert.equal(await page.locator("#showLevels").isChecked(), false);
    await page.goto("http://explorer.invalid/compare/?showLevels=1");
    assert.equal(await page.locator("#plotBenchmark").inputValue(), "frontier");
    assert.equal(
      await page.locator(".point-toggle").count(),
      37,
      "all levels of the flagship model lines",
    );
    const openaiDots = await page.evaluate(() => {
      const plan = planByName.get("ChatGPT Pro 200")!;
      const models = comparisonModels(plan);
      const keys = plottedScorePoints.map(
        (p) => p.plan.name + "|" + p.model + "|" + p.effort,
      );
      const count = (model: string) =>
        plottedScorePoints.filter((p) => p.model === model).length;
      return {
        models,
        astra62: count("GPT-6.2 Astra"),
        astra6: count("GPT-6 Astra"),
        astra63: count("GPT-6.3 Astra"),
        sol61: count("GPT-6.1 Sol"),
        sol: count("GPT-6.2 Sol"),
        terra: count("GPT-6.1 Terra"),
        duplicateKeys: keys.filter((k, i) => keys.indexOf(k) !== i),
        coverage:
          document.querySelector(".variant-coverage")?.textContent || "",
      };
    });
    assert(
      !openaiDots.models.includes("GPT-6.2 Astra"),
      "superseded Astra is off the workload list",
    );
    assert(!openaiDots.models.includes("GPT-6 Astra"));
    assert(!openaiDots.models.includes("GPT-6.1 Sol"));
    assert(openaiDots.models.includes("GPT-6.3 Astra"));
    assert(openaiDots.models.includes("GPT-6.2 Sol"));
    assert(openaiDots.models.includes("GPT-6.1 Terra"));
    assert.equal(openaiDots.astra62, 0);
    assert.equal(openaiDots.astra6, 0);
    assert.equal(openaiDots.sol61, 0);
    assert.equal(openaiDots.astra63, 5);
    assert.equal(openaiDots.sol, 5);
    assert.equal(openaiDots.terra, 0, "small model lines stay off the chart");
    assert.deepEqual(openaiDots.duplicateKeys, []);
    assert(
      !openaiDots.coverage.includes("GPT-6.2 Astra"),
      "Models & levels omits superseded Astra",
    );
    assert(!openaiDots.coverage.includes("GPT-6 Astra"));
    assert(!openaiDots.coverage.includes("GPT-6.1 Sol"));
    assert(openaiDots.coverage.includes("GPT-6.3 Astra"));
    assert(openaiDots.coverage.includes("GPT-6.2 Sol"));
    const evidence = await page.evaluate(() => {
      $("capSearch").value = "Pro 200 GPT-6.3 Astra";
      renderGuideCapacity();
      const cell = [...$("capacityBody").querySelectorAll("tr")].find((tr) =>
        /ChatGPT Pro 200[\s\S]*GPT-6\.3 Astra/.test(tr.textContent || ""),
      );
      const label = cell?.querySelector(".more > b");
      const details = cell?.querySelector(".more details")?.textContent || "";
      $("capSearch").value = "";
      renderGuideCapacity();
      return {
        text: label?.textContent,
        title: label?.getAttribute("title"),
        aria: label?.getAttribute("aria-label"),
        details,
      };
    });
    assert.equal(
      evidence.text,
      "Provisional · OpenAI’s stated 3× of GPT-6.2 Astra",
    );
    assert.match(evidence.title || "", /Outside tests on Pro/);
    assert.equal(evidence.title, evidence.aria);
    assert.match(evidence.details, /Pro 200 monthly fee × 46/);
    assert.equal(
      await page
        .locator('.level-point[data-level-plan="Google AI Ultra 20×"]')
        .count(),
      8,
      "Google has nine flagship model/level results including the selected point; Carbon and Hydrogen stay off",
    );
    assert.equal(
      await page
        .locator('.level-point[data-level-plan="Claude Ultra"]')
        .count(),
      14,
      "Claude has fifteen single-model combinations without Haiku; the mixed fallback cost is unallocated",
    );
    assert.equal(
      await page.locator(".level-point[title]").count(),
      0,
      "no duplicate browser-native hover tooltip",
    );
    await page.locator("#plotBenchmark").selectOption("codingIndex");
    assert.equal(await page.locator(".rank-plan").count(), 4);
    assert(
      await page.locator("#showLevels").isChecked(),
      "the shared link keeps all levels on",
    );
    assert((await page.locator(".level-point").count()) > 5);
    await page.mouse.move(0, 0);
    assert.equal(
      await page.locator(".score-label-text:visible").count(),
      0,
      "a fresh chart has no preselected points",
    );
    await page.locator("#showLevels").uncheck();
    await page.reload();
    assert.equal(
      await page.locator(".level-point").count(),
      0,
      "shared links retain selected-level-only mode",
    );
    assert.equal(await page.locator("#showLevels").isChecked(), false);
    assert.equal(
      await page.locator(".score-model-fields:visible").count(),
      0,
      "no plan editor opens until a plan is selected",
    );
    assert.match(
      await page.locator(".rank-plan").first().innerText(),
      /Claude Ultra/,
    );
    await page.locator("#scoreRank").selectOption("cost");
    assert.match(
      await page.locator(".rank-plan").first().innerText(),
      /ChatGPT Pro 200/,
    );
    const claude = page.locator('.rank-plan[data-score-plan="Claude Ultra"]');
    await claude.focus();
    await page.keyboard.press("Enter");
    assert.equal(await claude.getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator(".score-model-fields:visible").count(), 1);
    assert(await page.locator('[data-model-plan="Claude Ultra"]').isVisible());
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /Claude Ultra/,
    );
    await page.mouse.move(0, 0);
    assert.equal(
      await page.locator(".score-label-text:visible").count(),
      0,
      "opening a plan editor does not select chart points",
    );
    await page
      .locator('[data-effort-plan="Claude Ultra"]')
      .selectOption("Xhigh");
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /\$1.3[\s\S]*Fable 5.2 · Xhigh/,
    );
    assert.equal(
      await page.evaluate(
        () =>
          (document.activeElement as HTMLElement | null)?.dataset.effortPlan,
      ),
      "Claude Ultra",
      "focus survives re-ranking",
    );
    await page.locator("#showLevels").check();
    assert((await page.locator(".level-point").count()) > 5);
    // At some widths Gemini Helium Medium on Google AI Ultra 20× covers this
    // point (34 pts each). Click it where the mouse can reach it; where it is
    // covered, check that Helium is the cover and select it from the keyboard.
    const astraLow = page.locator(
      '.level-point[data-level-plan="ChatGPT Pro 200"][data-level-model="GPT-6.3 Astra"][data-level="Low"]',
    );
    const cover = await astraLow.evaluate((point) => {
      const box = point.getBoundingClientRect();
      const top = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      const covering = top?.closest<HTMLElement>(".level-point");
      return !top || point.contains(top)
        ? null
        : (covering?.dataset.levelModel ?? "") +
            " " +
            (covering?.dataset.level ?? "");
    });
    if (cover === null) await astraLow.click();
    else {
      assert.equal(
        cover,
        "Gemini Helium Medium",
        "only the documented Helium point may cover GPT-6.3 Astra Low",
      );
      await astraLow.focus();
      await page.keyboard.press("Enter");
    }
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /34 pts[\s\S]*GPT-6.3 Astra · Low/,
    );
    assert.equal(
      await page.locator('[data-effort-plan="ChatGPT Pro 200"]').inputValue(),
      "",
    );
    await page.reload();
    assert.equal(await page.locator("#scoreRank").inputValue(), "cost");
    assert(await page.locator("#showLevels").isChecked());
    assert.equal(
      await page.locator('[data-effort-plan="ChatGPT Pro 200"]').inputValue(),
      "",
    );
    await page.locator("#plotBenchmark").selectOption("atlas");
    assert.equal(
      await page.locator(".level-point").count(),
      0,
      "no inferred API costs for missing benchmarks",
    );
    assert.equal(await page.locator(".score-dot:not(.variant-dot)").count(), 0);
    assert.equal(
      await page.locator(".rank-plan").count(),
      4,
      "ranked scores survive missing cost",
    );
    await page.locator('.rank-plan[data-score-plan="Claude Ultra"]').click();
    assert.match(await page.locator("#scoreReadout").innerText(), /Unknown/);
    assert(await page.locator('[data-model-plan="Claude Ultra"]').isVisible());
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "viewport overflow at " + width,
    );
    // The reported turns route must show every supported model/level, on every axis.
    await page.goto(
      "http://explorer.invalid/compare/?showLevels=1&x=turns&point=Google+AI+Ultra+20%C3%97",
    );
    assert.equal(
      await page.locator("#plotBenchmark").inputValue(),
      "frontier",
      "turns default chooses its own best coverage",
    );
    assert.match(
      await page.locator(".score-x-title").first().innerText(),
      /log scale/,
    );
    await page.locator("#plotScale").selectOption("linear");
    assert.doesNotMatch(
      await page.locator(".score-x-title").first().innerText(),
      /log scale/,
    );
    await page.locator("#plotValue").selectOption("subscriptionCost");
    assert(
      await page.locator("#costScaleNote").isVisible(),
      "cost view labels its fixed log axis",
    );
    assert.equal(
      await page.locator("#plotScale").isVisible(),
      false,
      "a retained linear preference must not mislabel the cost axis",
    );
    await page.locator("#plotValue").selectOption("turns");
    await page.reload();
    assert.equal(
      await page.locator("#plotScale").inputValue(),
      "linear",
      "explicit scale persists",
    );
    await page.locator("#plotScale").selectOption("auto");
    await page.locator("#plotBenchmark").selectOption("terminal");
    await page.reload();
    assert.equal(
      await page.locator("#plotBenchmark").inputValue(),
      "terminal",
      "an explicit benchmark stays fixed even when another has more coverage",
    );
    await page.locator("#plotBenchmark").selectOption("frontier");
    assert(await page.locator("#showLevels").isEnabled());
    assert((await page.locator(".level-point").count()) > 5);
    const before = (await page.locator(".score-area").boundingBox())!.y;
    assert(before < 640, "chart is visible below the three budget presets");
    await page.locator("#scoreOptions > summary").click();
    assert.equal(
      (await page.locator(".score-area").boundingBox())!.y,
      before,
      "opening assumptions does not move chart",
    );
    assert(
      await page.locator("#scoreScenario").isVisible(),
      "allowance use remains editable in popover",
    );
    await page.locator("#scoreOptions > summary").click();
    for (const metric of [
      "subscriptionCost",
      "turns",
      "attemptCost",
      "perDollar",
      "tasks",
      "fee",
    ]) {
      await page.locator("#plotValue").selectOption(metric);
      assert(await page.locator("#showLevels").isEnabled());
      const variants = await page.locator(".level-point").evaluateAll((els) =>
        els.map((el) => ({
          model: el.dataset.levelModel,
          x: parseFloat(el.parentElement!.style.left),
          y: parseFloat(el.parentElement!.style.bottom),
        })),
      );
      assert(variants.length > 5, metric + " has alternate models and levels");
      assert(
        variants.some((p) => p.model === "GPT-6.2 Sol"),
        metric + " includes an alternate model from the same plan",
      );
      assert(
        variants.every((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100),
        metric + " bounds include all variants",
      );
      const units = await page
        .locator(".level-point")
        .first()
        .getAttribute("aria-label");
      if (metric === "turns") assert.match(units ?? "", /turns per month/);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "no overflow on " + metric,
      );
    }
    await page.locator("#plotValue").selectOption("subscriptionCost");
    await page.locator("#plotBenchmark").selectOption("frontier");
    await page.locator(".variant-coverage > summary").click();
    const alternate = page.locator(
      '.variant-coverage button[data-level-plan="Claude Ultra"][data-level-model="Opus 5.5"][data-level="Medium"]',
    );
    assert(
      await alternate.isVisible(),
      "overlapping points also have an accessible list",
    );
    await alternate.click();
    assert.equal(
      await page.locator('[data-model-plan="Claude Ultra"]').inputValue(),
      "",
    );
    assert.equal(
      await page.locator('[data-effort-plan="Claude Ultra"]').inputValue(),
      "",
    );
    await page.reload();
    assert.equal(
      await page.locator('[data-model-plan="Claude Ultra"]').inputValue(),
      "",
    );
    assert.equal(
      await page.locator('[data-effort-plan="Claude Ultra"]').inputValue(),
      "",
    );
    await page.locator("#showLevels").uncheck();
    assert.equal(await page.locator(".level-point").count(), 0);
    assert.equal(await page.locator(".score-dot:not(.variant-dot)").count(), 4);
    await page.goto(
      "http://explorer.invalid/compare/?showLevels=1&benchmark=codingIndex&x=turns&plans=ChatGPT+Pro+200&point=ChatGPT+Pro+200&runs=" +
        encodeURIComponent(
          JSON.stringify([["ChatGPT Pro 200", "GPT-6.2 Sol", "High"]]),
        ),
    );
    assert.equal(
      await page.locator(".score-dot:not(.variant-dot)").count(),
      1,
      "sourced Sol value-ratio is plotted at High",
    );
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /47 pts[\s\S]*6,700–12,000/,
    );
    await page.locator("#scoreReadout .selected-calculation > summary").click();
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /Modeled, not a measured subscription benchmark[\s\S]*22× API value/,
    );
    await page.locator("#scoreOptions > summary").click();
    await page.locator("#allowEffortEstimates").uncheck();
    assert.equal(
      await page.locator("#plotValue").inputValue(),
      "turns",
      "a data gap must not silently change the axis",
    );
    assert.equal(
      await page.locator(".score-dot:not(.variant-dot)").count(),
      1,
      "value-ratio estimates remain available without cross-effort quota transfer",
    );
    await page.reload();
    assert.equal(
      await page.locator("#allowEffortEstimates").isChecked(),
      false,
      "strict mode persists in the URL",
    );
    assert(
      (await page.locator(".level-point").count()) > 0,
      "other models still plot when selected run is missing",
    );
    assert.equal(await page.locator(".score-area").count(), 1);
    if (width === 320) {
      const rankUrl = new URL(
        "http://explorer.invalid/compare/?benchmark=frontier&x=tasks&use=1",
      );
      rankUrl.searchParams.append("plans", "Muse Code Power");
      rankUrl.searchParams.append("plans", "ChatGPT Pro 200");
      rankUrl.searchParams.set(
        "runs",
        JSON.stringify([
          ["Muse Code Power", "Muse Wonder Full", "Max"],
          ["ChatGPT Pro 200", "GPT-6.2 Sol", "Low"],
        ]),
      );
      await page.goto(rankUrl.href);
      const firstPlan = page.locator(".rank-plan").first();
      assert.equal(
        await firstPlan.getAttribute("data-score-plan"),
        "Muse Code Power",
      );
      assert.equal(
        await page
          .locator('.score-label[data-score-plan="Muse Code Power"]')
          .count(),
        0,
      );
      assert.equal(
        await page
          .locator('.score-label[data-score-plan="ChatGPT Pro 200"]')
          .count(),
        1,
      );
      await page.locator("#scoreRank").selectOption("cost");
      assert.equal(
        await firstPlan.getAttribute("data-score-plan"),
        "ChatGPT Pro 200",
        "plans without task estimates rank after plans with estimated tasks",
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "Explorer verified at " +
        width +
        "px: rank, selection, levels, shared state, missing costs.",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
