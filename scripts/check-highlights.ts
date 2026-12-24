import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, type Locator } from "playwright";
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
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: width === 1440 ? "light" : "dark",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(7000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://highlights.invalid/**", (route) =>
      route.fulfill({ contentType: "text/html", body: html }),
    );
    await page.goto(
      "http://highlights.invalid/compare/?showLevels=1&benchmark=terminal",
    );
    const points = page.locator(".score-area button[data-point-key]");
    const astra = (effort: string) =>
      page
        .locator(".score-area button[data-point-key]")
        .filter({ hasText: "GPT-6.3 Astra " + effort });
    assert.equal(await points.count(), 37);
    assert.equal(
      await page.locator(".score-dot.active").count(),
      0,
      "fresh comparison has no preselected points",
    );
    assert.equal(await page.locator(".point-chip").count(), 0);
    assert(await page.locator("#scoreReadout").isHidden());
    assert.equal(
      await page.locator('.rank-plan[aria-expanded="true"]').count(),
      0,
      "fresh comparison must not promote the first plan",
    );
    const modelNames = page.locator(".model-name");
    assert((await modelNames.count()) > 0, "a fresh chart names its models");
    await astra("High").focus();
    await page.keyboard.press("Enter");
    assert.equal(
      await modelNames.count(),
      0,
      "selecting a point hides the other model names",
    );
    await page.locator("#clearScoreHighlights").click();
    assert(
      (await modelNames.count()) > 0,
      "clearing the selection brings the model names back",
    );
    await astra("High").focus();
    await page.keyboard.press("Enter");
    // ChatGPT Pro 200 is measured for GPT-6.3 Astra, so it is not provisional.
    const headline = page.locator(".estimate-evidence span").filter({
      hasText: "Plan measurement dated 14 Dec 2026",
    });
    assert.match(await headline.innerText(), /^Priors · /);
    await page.locator(".selected-calculation summary").click();
    assert.match(
      await page.locator(".selected-calculation").innerText(),
      /52× API value[\s\S]*SemiAnalysis measured ChatGPT Pro 20x/,
    );
    assert.doesNotMatch(
      await page.locator(".selected-calculation").innerText(),
      /Provisional/,
    );
    assert(
      await page.locator(".score-models").isVisible(),
      "existing plan sidebar stays visible",
    );
    assert(
      await page.locator("#plotBenchmark").isVisible(),
      "existing controls stay in place",
    );
    assert(await page.locator(".score-area").isVisible());
    await astra("Medium").focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await page.locator(".point-reference").allTextContents(), [
      "A",
      "B",
    ]);
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /Trade-off:.*47% cheaper per [\s\S]*3\.5 percentage points lower/,
      "second selection is compared against the first, using unrounded costs",
    );
    await page.reload();
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /47% cheaper[\s\S]*3\.5 percentage points lower/,
      "pair and selection order survive shared state",
    );
    assert.equal(
      await page.locator("#scorePairComparison").getAttribute("aria-live"),
      "polite",
    );
    await page.locator("#plotBenchmark").selectOption("intelligence");
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /\bpoints\b/,
    );
    assert.doesNotMatch(
      await page.locator("#scorePairComparison").innerText(),
      /percentage points/,
      "index scores use points, not percentages",
    );
    await page.locator("#plotBenchmark").selectOption("atlas");
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /Comparison unavailable/,
      "hidden or missing selections never produce a stale ratio",
    );
    await page.locator("#plotValue").selectOption("turns");
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /per T3 turn|same cost|cost difference unclear/,
      "T3 costs remain comparable when benchmark task costs are missing",
    );
    await page.locator("#plotBenchmark").selectOption("terminal");
    await page.locator("#plotValue").selectOption("turns");
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /per T3 turn|same cost|cost difference unclear/,
      "monthly turn views compare subscription costs per T3 turn",
    );
    await page.locator("#plotValue").selectOption("fee");
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /same cost\./,
      "equal monthly fees have a unit ratio",
    );
    await page.locator("#plotValue").selectOption("subscriptionCost");
    const ratioCases = await page.evaluate(() => [
      comparisonCostRatio([2, 4], [1, 6]),
      comparisonCostRatio([2, 2], [0, 0]),
      comparisonCostRatio([0, 0], [1, 1]),
      comparisonCostRatio(null, [1, 1]),
      comparisonCostRatio([2, 2], [2, 2]),
      comparisonCostRatio([2, Infinity], [1, 2]),
    ]);
    assert.deepEqual(
      ratioCases,
      [[0.25, 3], [0, 0], null, null, [1, 1], null],
      "ratio arithmetic preserves uncertainty and rejects unknown or zero denominators",
    );
    await astra("Xhigh").focus();
    await page.keyboard.press("Space");
    assert.equal(
      await page.locator(".point-comparison").count(),
      0,
      "three selections do not imply an arbitrary pair",
    );
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /Keep two points selected/,
    );
    assert.equal(await page.locator(".score-dot.active").count(), 3);
    for (const level of ["Medium", "High", "Xhigh"])
      assert.equal(await astra(level).getAttribute("aria-pressed"), "true");
    assert.equal(
      await page.locator('[data-effort-plan="ChatGPT Pro 200"]').inputValue(),
      "",
      "point selection does not replace a plan default",
    );
    assert.match(
      await page.locator("#scorePeek").innerText(),
      /GPT-6.3 Astra Xhigh/,
    );
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /GPT-6.3 Astra · Xhigh/,
    );
    await page.reload();
    for (const level of ["Medium", "High", "Xhigh"])
      assert.equal(
        await astra(level).getAttribute("aria-pressed"),
        "true",
        "highlight survives reload",
      );
    await page.locator("#plotBenchmark").selectOption("intelligence");
    for (const level of ["Medium", "High", "Xhigh"])
      assert.equal(
        await astra(level).getAttribute("aria-pressed"),
        "true",
        "highlight survives benchmark changes",
      );
    await page.locator("#plotValue").selectOption("attemptCost");
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /Measured API \/ attempt/,
    );
    await page.locator("#plotBenchmark").selectOption("atlas");
    assert.equal(
      await points.count(),
      0,
      "missing costs do not become invented points",
    );
    assert.equal(
      await page.locator(".point-chip").count(),
      3,
      "unavailable selections retained",
    );
    await page.locator("#plotBenchmark").selectOption("terminal");
    assert.equal(await page.locator(".score-dot.active").count(), 3);
    await page
      .locator(
        '#scoreHighlights button[aria-label="Unselect ChatGPT Pro 200, GPT-6.3 Astra Medium"]',
      )
      .click();
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /cheaper per attempt but 2\.5 percentage points lower/,
      "comparison updates when a selected point is removed",
    );
    assert.equal(await astra("Medium").getAttribute("aria-pressed"), "false");
    assert.equal(await astra("High").getAttribute("aria-pressed"), "true");
    await page.locator("#clearScoreHighlights").click();
    assert.equal(await page.locator(".score-dot.active").count(), 0);
    assert(await page.locator("#scoreReadout").isHidden());
    assert.equal(await page.evaluate(() => scoreSelection), "");
    assert.equal(
      await page.locator(".point-comparison").count(),
      0,
      "clear removes stale comparison",
    );
    await page.reload();
    assert.equal(
      await page.locator(".score-dot.active").count(),
      0,
      "explicit clear survives reload",
    );
    assert(await page.locator("#scoreReadout").isHidden());
    await astra("Medium").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".score-dot.active").count(), 1);
    await page.keyboard.press("Enter");
    assert.equal(
      await page.locator(".score-dot.active").count(),
      0,
      "same point toggles off",
    );
    await page.locator(".variant-coverage > summary").click();
    await page
      .locator(
        '.variant-coverage [data-level-model="GPT-6.3 Astra"][data-level="Medium"]',
      )
      .click();
    assert.equal(await astra("Medium").getAttribute("aria-pressed"), "true");
    // Crowded dots stay clickable even when another point's hit area overlaps.
    await page.goto(
      "http://highlights.invalid/compare/?showLevels=1&benchmark=codingIndex&runs=" +
        encodeURIComponent(
          JSON.stringify([["Claude Ultra", "Fable 5.2", "High"]]),
        ),
    );
    const fable = page.locator('.score-label[data-score-plan="Claude Ultra"]');
    const center = await fable.locator("..").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y };
    });
    await page.mouse.move(center.x, center.y);
    assert.match(
      await page.locator("#scorePeek").innerText(),
      /Fable 5.2 High/,
      "hover resolves to the nearest mark",
    );
    assert.equal(
      await page.locator(".score-axis-guide.is-preview").count(),
      1,
      "hover shows a temporary axis guide",
    );
    assert.match(
      await page
        .locator(".score-axis-guide.is-preview .score-y-tag")
        .innerText(),
      /\d/,
    );
    assert.match(
      await page
        .locator(".score-axis-guide.is-preview .score-x-tag")
        .innerText(),
      /\$|\d/,
    );
    await page.mouse.click(center.x, center.y);
    assert.equal(
      await fable.getAttribute("aria-pressed"),
      "true",
      "click resolves to the nearest mark",
    );
    // Regression: a pinned label used to steal clicks from a nearby Google dot.
    await page.goto(
      "http://highlights.invalid/compare/?showLevels=1&benchmark=terminal",
    );
    const opusLow = page
      .locator(".point-toggle")
      .filter({ hasText: "Opus 5.6 Low" });
    const neonLow = page
      .locator(".point-toggle")
      .filter({ hasText: "Gemini 4 Neon Low" });
    const centerOf = async (locator: Locator) => {
      await locator.scrollIntoViewIfNeeded();
      return locator.locator("..").evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y };
      });
    };
    const opusCenter = await centerOf(opusLow);
    await page.mouse.click(opusCenter.x, opusCenter.y);
    const neonCenter = await centerOf(neonLow);
    await page.mouse.click(neonCenter.x, neonCenter.y);
    assert.equal(
      await opusLow.getAttribute("aria-pressed"),
      "true",
      "neighbor click does not unpin Claude",
    );
    assert.equal(
      await neonLow.getAttribute("aria-pressed"),
      "true",
      "neighbor Google dot is independently selectable",
    );
    assert(
      await page
        .locator(".score-dot.active .point-annotation")
        .evaluateAll((labels) =>
          labels.every((el) => getComputedStyle(el).pointerEvents === "none"),
        ),
    );
    const pinned = page
      .locator(".point-chip")
      .filter({ hasText: "Opus 5.6 Low" });
    assert.match(
      await pinned.innerText(),
      /Claude Ultra[\s\S]*64.6%[\s\S]*\$0.025/,
      "pinned rows expose score, cost and plan together",
    );
    assert.match(
      await page.locator("#scorePairComparison").innerText(),
      /Opus 5\.6 Low on Claude Ultra wins: \+31\.8 percentage points, \d+%–\d+% cheaper per benchmark task/,
      "points from different plans compare on the same benchmark",
    );
    assert(
      await page
        .locator(
          '[data-editor-plan="Google AI Ultra 20×"] .score-inspected-point',
        )
        .isHidden(),
      "selected point details stay with the pinned points",
    );
    // Hover must end when leaving a dot, even while staying within scoreFigure.
    await page.mouse.move(opusCenter.x, opusCenter.y);
    assert.match(await page.locator("#scorePeek").innerText(), /Opus 5.6 Low/);
    const area = await page.locator(".score-area").boundingBox();
    assert(area);
    await page.mouse.move(area.x + area.width - 2, area.y + area.height - 2);
    assert(
      await page.locator("#scorePeek").isHidden(),
      "empty plot space clears hover details",
    );
    assert.equal(
      await page.locator(".score-axis-guide.is-preview").count(),
      0,
      "empty plot space clears the hover guides",
    );
    assert.equal(
      await page.locator(".score-axis-guide:not(.is-preview)").count(),
      2,
      "pinned points keep their axis guides after hover ends",
    );
    assert.equal(
      await page.locator(".score-y-tag").count(),
      2,
      "pinned points keep Y-axis value tags",
    );
    assert.equal(
      await page.locator(".score-x-tag").count(),
      2,
      "pinned points keep X-axis value tags",
    );
    const guideStyle = await page
      .locator(".score-axis-guide:not(.is-preview)")
      .first()
      .evaluate((el) => {
        const guide = el as HTMLElement;
        const h = guide.querySelector(".score-guide-h");
        const tag = guide.querySelector(".score-y-tag");
        return {
          hasH: !!h,
          hasV: !!guide.querySelector(".score-guide-v"),
          yTag: tag?.textContent ?? "",
          xTag: guide.querySelector(".score-x-tag")?.textContent ?? "",
          color: guide.style.getPropertyValue("--guide-color"),
        };
      });
    assert(guideStyle.hasH && guideStyle.hasV, "guides draw both axes");
    assert.match(guideStyle.yTag, /\d/);
    assert.match(guideStyle.xTag, /\$|\d/);
    assert.match(guideStyle.color, /var\(--series-/);
    const tagLayout = await page.evaluate(() => {
      const plot = document.querySelector(".score-plot");
      if (!(plot instanceof HTMLElement)) throw new Error("missing plot");
      const plotBox = plot.getBoundingClientRect();
      const yTags = [
        ...document.querySelectorAll<HTMLElement>(".score-y-tag"),
      ].map((tag) => {
        const box = tag.getBoundingClientRect();
        return {
          text: tag.textContent ?? "",
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
          width: box.width,
          height: box.height,
        };
      });
      const xTags = [
        ...document.querySelectorAll<HTMLElement>(".score-x-tag"),
      ].map((tag) => {
        const box = tag.getBoundingClientRect();
        return {
          text: tag.textContent ?? "",
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
        };
      });
      return {
        plotLeft: plotBox.left,
        plotRight: plotBox.right,
        plotTop: plotBox.top,
        plotBottom: plotBox.bottom,
        yTags,
        xTags,
      };
    });
    for (const tag of tagLayout.yTags) {
      assert(
        tag.left >= tagLayout.plotLeft - 0.5,
        "Y tag stays inside the plot gutter: " + tag.text,
      );
      assert(
        tag.right <= tagLayout.plotRight + 0.5,
        "Y tag does not spill past the plot: " + tag.text,
      );
      assert.match(tag.text, /^\d/);
    }
    for (let i = 1; i < tagLayout.yTags.length; i++) {
      const prev = tagLayout.yTags[i - 1],
        cur = tagLayout.yTags[i];
      const ordered = [prev, cur].sort((a, b) => a.top - b.top);
      assert(
        ordered[1].top >= ordered[0].bottom - 0.5,
        "close Y tags stack without overlapping",
      );
    }
    for (const tag of tagLayout.xTags) {
      assert(
        tag.left >= tagLayout.plotLeft - 0.5,
        "X tag stays inside the plot gutter: " + tag.text,
      );
      assert(
        tag.right <= tagLayout.plotRight + 0.5,
        "X tag does not spill past the plot: " + tag.text,
      );
    }
    // Test focus separately from the pointer events triggered by scrolling.
    const focusWithoutScrolling = (locator: Locator) =>
      locator.evaluate((element) => {
        if (!(element instanceof HTMLElement))
          throw new Error("Expected a chart button");
        element.focus({ preventScroll: true });
      });
    const clear = page.locator("#clearScoreHighlights");
    await focusWithoutScrolling(clear);
    await focusWithoutScrolling(opusLow);
    await page.locator("#scorePeek").waitFor({ state: "visible" });
    await focusWithoutScrolling(clear);
    assert(
      await page.locator("#scorePeek").isHidden(),
      "moving keyboard focus clears details",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "pinned comparison fits at " + width,
    );
    // Every score chart has the same visual direction, including both scale modes.
    if (width === 390 || width === 1440) {
      for (const metric of [
        "subscriptionCost",
        "attemptCost",
        "fee",
        "turns",
        "tasks",
        "perDollar",
      ]) {
        await page.locator("#plotValue").selectOption(metric);
        for (const scale of metric === "subscriptionCost"
          ? ["log"]
          : ["linear", "log"]) {
          if (metric !== "subscriptionCost") {
            // A measured zero (GPT-6 Luna at Low resolves no Terminal trials) has no log position.
            const zero = await page.evaluate(() =>
              plottedScorePoints.some((p) => !(p.low > 0 && p.high > 0)),
            );
            assert.equal(
              await page.locator("#plotScale [value=log]").isDisabled(),
              zero,
              "log scale is offered exactly when every value is positive",
            );
            if (scale === "log" && zero) continue;
            await page.locator("#plotScale").selectOption(scale);
          }
          assert.match(
            await page.locator(".explorer-plot-heading").innerText(),
            /Top right is better/,
          );
          const geometry = await page.evaluate(() => ({
            logarithmic: scoreFigure.classList.contains("log-axis"),
            points: plottedScorePoints.map((p) => ({
              low: p.low,
              high: p.high,
              x: p.x!,
              y: p.y!,
              score: p.score,
            })),
            ticks: [
              ...scoreFigure.querySelectorAll<HTMLElement>(".score-x-tick"),
            ].map((el) => ({
              x: parseFloat(el.style.left),
              value: Number((el.textContent ?? "").replace(/[^\d.]/g, "")),
            })),
            ranges: [
              ...scoreFigure.querySelectorAll<HTMLElement>(".score-range"),
            ].map((el) => ({
              x: parseFloat(el.style.left),
              width: parseFloat(el.style.width),
            })),
            grids: [
              ...scoreFigure.querySelectorAll<HTMLElement>(".score-log-grid"),
            ]
              .map((el) => parseFloat(el.style.left))
              .sort((a, b) => a - b),
          }));
          const cost = ["subscriptionCost", "attemptCost", "fee"].includes(
            metric,
          );
          const ordered = geometry.points
            .map((p) => ({
              ...p,
              value: geometry.logarithmic
                ? Math.sqrt(p.low * p.high)
                : (p.low + p.high) / 2,
            }))
            .sort((a, b) => a.value - b.value);
          assert(
            ordered.length > 1,
            metric + " has multiple measured configurations",
          );
          for (let i = 1; i < ordered.length; i++) {
            assert(
              cost
                ? ordered[i].x <= ordered[i - 1].x + 1e-8
                : ordered[i].x >= ordered[i - 1].x - 1e-8,
              metric + " improves to the right on " + scale,
            );
          }
          for (let i = 1; i < geometry.ticks.length; i++)
            assert(
              cost
                ? geometry.ticks[i].value < geometry.ticks[i - 1].value
                : geometry.ticks[i].value > geometry.ticks[i - 1].value,
              metric + " tick order",
            );
          assert(
            geometry.ranges.every(
              (r) => r.width > 0 && r.x >= -1e-8 && r.x + r.width <= 100 + 1e-8,
            ),
            "uncertainty ranges stay valid after mirroring",
          );
          if (geometry.logarithmic)
            assert.deepEqual(
              geometry.grids,
              geometry.ticks.map((t) => t.x),
              "log grid follows the displayed ticks",
            );
        }
      }
    }
    // Edge packing must keep distinct X tags separated after clamping.
    if (width === 390 || width === 1440) {
      const assertPackedXTags = async (label: string) => {
        const layout = await page.evaluate(() => {
          const area = document.querySelector(".score-area");
          if (!(area instanceof HTMLElement)) throw new Error("missing area");
          const box = area.getBoundingClientRect();
          const tags = [
            ...document.querySelectorAll<HTMLElement>(".score-x-tag"),
          ]
            .map((tag) => {
              const r = tag.getBoundingClientRect();
              return {
                text: tag.textContent ?? "",
                left: r.left - box.left,
                right: r.right - box.left,
              };
            })
            .sort((a, b) => a.left - b.left);
          return { width: box.width, tags };
        });
        assert.equal(
          layout.tags.length,
          2,
          label + " keeps two distinct X tags",
        );
        assert.notEqual(
          layout.tags[0].text,
          layout.tags[1].text,
          label + " tags stay distinct",
        );
        assert(
          layout.tags[1].left >= layout.tags[0].right - 0.5,
          label + " X tags stay separated after edge packing",
        );
        for (const tag of layout.tags) {
          assert(
            tag.left >= -0.5 && tag.right <= layout.width + 0.5,
            label + " X tag stays inside the plot: " + tag.text,
          );
        }
      };
      const feePlans = new URLSearchParams([
        ["benchmark", "frontier"],
        ["x", "fee"],
        ["scale", "linear"],
        ["plans", "Claude Pro"],
        ["plans", "Claude Team Standard"],
        ["plans", "Claude Ultra"],
        ["plans", "Google AI Ultra 20×"],
      ]);
      await page.goto(
        "http://highlights.invalid/compare/?showLevels=1&" + feePlans,
      );
      await page.locator("#plotValue").selectOption("fee");
      await page.locator("#plotScale").selectOption("linear");
      await page
        .locator('.score-area button[data-score-plan="Claude Pro"]')
        .filter({ hasText: "Opus 5.6 Max" })
        .first()
        .click({ force: true });
      await page
        .locator('.score-area button[data-score-plan="Claude Team Standard"]')
        .filter({ hasText: "Opus 5.6 Max" })
        .first()
        .click({ force: true });
      await assertPackedXTags("right-edge fee");
      await page.locator("#clearScoreHighlights").click();
      await page.locator("#plotValue").selectOption("tasks");
      await page.locator("#plotScale").selectOption("linear");
      await page
        .locator('.score-area button[data-score-plan="Claude Ultra"]')
        .filter({ hasText: "Fable 5.2 Max" })
        .first()
        .click({ force: true });
      await page
        .locator('.score-area button[data-score-plan="Claude Ultra"]')
        .filter({ hasText: "Fable 5.2 Xhigh" })
        .first()
        .click({ force: true });
      await assertPackedXTags("left-edge tasks");
    }
    // Defaults and legacy links still resolve the exact named run.
    await page.goto(
      "http://highlights.invalid/compare/?showLevels=1&benchmark=frontier&point=ChatGPT+Pro+200&runs=" +
        encodeURIComponent(
          JSON.stringify([["ChatGPT Pro 200", "GPT-6.2 Sol", "Low"]]),
        ),
    );
    assert.match(
      await page.locator("#scoreReadout").innerText(),
      /GPT-6.2 Sol · Low/,
    );
    assert.equal(
      await page.locator('[data-effort-plan="ChatGPT Pro 200"]').inputValue(),
      "Low",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "no overflow at " + width,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Point highlights verified at " +
        width +
        "px: multiple efforts, keyboard, links, axes, missing data, clear, exact model list.",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
