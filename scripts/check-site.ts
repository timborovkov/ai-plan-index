import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const file = new URL(
  "../outputs/AI subscription value.html#compare",
  import.meta.url,
);
const standaloneHTTP = process.env.STANDALONE_HTTP === "1";
const standaloneHTML = standaloneHTTP
  ? await readFile(
      fileURLToPath(
        new URL("../outputs/AI subscription value.html", import.meta.url),
      ),
      "utf8",
    )
  : null;
// Every coverage addition must retain its source value and matching run identity.
const coverageImports = await Promise.all(
  ["priors-2026-12-03-additional-coverage", "priors-2026-12-04-coverage"].map(
    async (name) =>
      JSON.parse(
        await readFile(
          new URL("../data/imports/" + name + ".json", import.meta.url),
          "utf8",
        ),
      ),
  ),
);
const importedData = new Map<
  string,
  (Record<string, unknown> & { model: string; effort: string })[]
>();
for (const addition of coverageImports.flatMap((report) => report.additions)) {
  if (!importedData.has(addition.file))
    importedData.set(
      addition.file,
      JSON.parse(
        await readFile(new URL("../" + addition.file, import.meta.url), "utf8"),
      ),
    );
  const row = importedData
    .get(addition.file)
    ?.find((r) => r.model === addition.model && r.effort === addition.effort);
  assert(row, "imported configuration remains indexed");
  for (const [field, value] of Object.entries(addition.fields))
    assert.deepEqual(
      row[field],
      value,
      addition.model + " " + addition.effort + " " + field,
    );
  assert(
    addition.observation.sourceUrl.startsWith("https://artificialanalysis.ai/"),
  );
  if ("fraction" in addition.fields) {
    assert.equal(row.fraction, addition.observation.value / 100);
    assert.equal(row.costPerTrial, addition.observation.costUsd ?? null);
  }
}
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.CHROME_CHANNEL || "chrome" },
);
try {
  const server = spawn(
    "bun",
    [fileURLToPath(new URL("./preview.ts", import.meta.url))],
    {
      env: { ...process.env, PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  try {
    const url = await new Promise<string>((resolve, reject) => {
      const lines = createInterface({ input: server.stdout });
      lines.once("line", (line) => {
        lines.close();
        resolve(line);
      });
      server.once("error", reject);
      server.once("exit", (code) =>
        reject(new Error("Preview exited with code " + code)),
      );
    });
    const legacyCompare = new URL(
      "compare/?benchmark=frontier&allowEffortEstimates=1&point=ChatGPT+Pro+200",
      url,
    );
    for (const asset of ["app.js", "data.json", "styles.css"]) {
      const assetURL = new URL(asset, url);
      const compressed = await fetch(assetURL, {
        headers: { "Accept-Encoding": "gzip" },
      });
      assert.equal(compressed.headers.get("content-encoding"), "gzip");
      assert.equal(compressed.headers.get("vary"), "Accept-Encoding");
      const etag = compressed.headers.get("etag");
      assert(etag);
      const body = await compressed.text();
      assert.equal(
        body,
        await readFile(new URL("../dist/" + asset, import.meta.url), "utf8"),
      );
      const cached = await fetch(assetURL, {
        headers: { "Accept-Encoding": "gzip", "If-None-Match": etag },
      });
      assert.equal(cached.status, 304, "unchanged assets need no new body");
      assert.equal(await cached.text(), "");
      const plain = await fetch(assetURL, {
        headers: { "Accept-Encoding": "gzip;q=0" },
      });
      assert.equal(plain.headers.get("content-encoding"), null);
      assert.equal(await plain.text(), body);
      assert.notEqual(plain.headers.get("etag"), etag);
    }
    legacyCompare.searchParams.set(
      "runs",
      JSON.stringify([
        ["ChatGPT Pro 200", "GPT-6.2 Sol", "Medium"],
        ["Grok Ultra", "Grok 4.7", "Xhigh"],
        ["Google AI Ultra 20×", "Gemini 4 Neon", "Medium"],
        ["Claude Ultra", "Opus 5.6", "Medium"],
      ]),
    );
    for (const [asset, type] of [
      ["favicon.svg", "image/svg+xml"],
      ["favicon.ico", "image/"],
      ["robots.txt", "text/plain"],
      ["sitemap.xml", "xml"],
      ["llms.txt", "text/plain"],
    ]) {
      const response = await fetch(new URL(asset, url));
      assert.equal(response.status, 200, asset);
      assert(response.headers.get("content-type")?.includes(type), asset);
    }
    for (const section of [
      "compare",
      "plans",
      "models",
      "allowances",
      "cloud",
      "workload",
      "sources",
    ]) {
      const route = new URL(section + "/", url);
      const response = await fetch(route);
      assert.equal(response.status, 200);
      const html = await response.text();
      const image = html.match(/property="og:image" content="([^"]+)"/)?.[1];
      const publicRoot = (
        process.env.SITE_URL || "https://plans.timb.dev"
      ).replace(/\/?$/, "/");
      assert.equal(
        image,
        new URL("social/" + section + ".png", publicRoot).href,
      );
      assert(
        html.includes(
          '<link rel="canonical" href="' +
            new URL(section + "/", publicRoot).href +
            '">',
        ),
      );
      assert(html.includes('<link rel="describedby"'));
      assert(html.includes("Download data (JSON)"));
      const png = Buffer.from(
        await (
          await fetch(new URL("social/" + section + ".png", url))
        ).arrayBuffer(),
      );
      assert.equal(png.subarray(1, 4).toString(), "PNG");
      assert.deepEqual(
        [png.readUInt32BE(16), png.readUInt32BE(20)],
        [1200, 630],
      );
    }
    for (const width of [390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 850 },
        reducedMotion: "reduce",
        colorScheme: width === 390 ? "dark" : "light",
      });
      for (const [path, target] of [
        ["compare/?figure=values", "#chart"],
        ["compare/", "#scoreFigure"],
        ["plans/?view=workloads", "#budgetExplorerRows"],
        [
          "compare/?x=turns&plans=Claude+Pro&plans=ChatGPT+Plus",
          "#scoreFigure",
        ],
        ["plans/", "#planBody"],
        ["allowances/", "#capacityBody"],
        ["cloud/", "#cloudGrid"],
        ["workload/", "#mixBody"],
        ["sources/", "#methods"],
        ["models/", "#overviewBody"],
        ["models/?view=rates", "#modelBody"],
        ["models/?view=costs", "#benchmarkBody"],
        ["models/?view=terminal", "#benchBody"],
        ["models/?view=repository", "#repositoryBody"],
        ["plans/?picker=1", "#comparePickerRows"],
      ]) {
        let loadingGeometry: Awaited<
          ReturnType<import("playwright").Locator["boundingBox"]>
        > = null;
        let resume = () => {};
        const gate = new Promise<void>((resolve) => {
          resume = resolve;
        });
        await page.route(
          "**/data.json*",
          async (request) => {
            await gate;
            await request.continue();
          },
          { times: 1 },
        );
        await page.goto(new URL(path, url).href, {
          waitUntil: "domcontentloaded",
        });
        try {
          const skeleton = page.locator(target + " [data-skeleton]").first();
          await skeleton.waitFor({ state: "visible" });
          assert.equal(await skeleton.getAttribute("aria-hidden"), "true");
          assert.equal(
            await page.locator("main").getAttribute("aria-busy"),
            "true",
          );
          assert.equal(
            await page
              .locator(target + " .sk-line")
              .first()
              .evaluate((el) => getComputedStyle(el).animationName),
            "none",
          );
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            path + " overflows during loading",
          );
          if (target === "#scoreFigure") {
            await page.evaluate(() => document.fonts.ready);
            loadingGeometry = await page
              .locator(".sk-score-main .score-area")
              .boundingBox();
            const main = await page.locator(".sk-score-main").boundingBox();
            const rail = await page.locator(".sk-score-models").boundingBox();
            assert(main && rail);
            assert(
              width <= 390 ? rail.y > main.y : rail.x > main.x + main.width,
              "loading uses the chart and plan layout",
            );
            assert.equal(
              await page.locator(".sk-plan").count(),
              path.includes("plans=") ? 2 : 4,
            );
            assert.equal(
              await page
                .locator("#plotBenchmark + .sk-field-value")
                .innerText(),
              "Loading benchmarks…",
            );
            if (path.includes("x=turns"))
              assert.match(
                await page.locator("#plotValue + .sk-field-value").innerText(),
                /turns per month/,
              );
            assert(
              await page
                .locator("#scoreOptions")
                .evaluate((el) => el instanceof HTMLElement && el.inert),
              "loading settings are inert",
            );
          }
        } finally {
          resume();
        }
        await page.waitForFunction(
          () => !document.documentElement.hasAttribute("data-load"),
        );
        assert.equal(await page.locator("[data-skeleton]").count(), 0);
        assert.equal(
          await page.locator("main").getAttribute("aria-busy"),
          null,
        );
        assert(
          await page.locator(target).evaluate((el) => el.children.length > 0),
        );
        if (path === "cloud/") {
          const search = page.getByRole("searchbox", {
            name: "Search cloud agents",
          });
          await search.fill("unmatched cloud agent");
          await page.getByText("No matching cloud agents.").waitFor();
          await search.fill("Codex Cloud");
          const card = page
            .locator(".cloud-card")
            .filter({ hasText: "Codex Cloud" });
          await card.locator("summary").click();
          assert.match(
            (await card
              .getByRole("link", { name: "Workflow docs" })
              .getAttribute("href")) ?? "",
            /^https:\/\//,
          );
          assert.equal(
            new URL(page.url()).searchParams.get("cloudSearch"),
            "Codex Cloud",
          );
        }
        if (path === "sources/") {
          await page
            .locator("#methods")
            .getByRole("link", { name: "Priors plan measurements" })
            .waitFor();
        }

        if (loadingGeometry) {
          const ready = await page
            .locator(".score-main .score-area")
            .boundingBox();
          assert(ready);
          for (const dimension of ["x", "width", "height"] as const)
            assert(
              Math.abs(ready[dimension] - loadingGeometry[dimension]) < 1,
              "chart " + dimension + " stays stable after loading",
            );
          assert(
            Math.abs(ready.y - loadingGeometry.y) < 16,
            "chart stays in place after loading",
          );
          assert(
            !(await page
              .locator("#scoreOptions")
              .evaluate((el) => el instanceof HTMLElement && el.inert)),
          );
          if (path.includes("x=turns"))
            assert.equal(
              await page.locator("#plotValue").inputValue(),
              "turns",
              "temporary loading display preserves shared settings",
            );
        }
      }
      await page.route(
        "**/data.json*",
        (request) => request.fulfill({ status: 503, body: "" }),
        { times: 1 },
      );
      const retryURL = new URL("plans/?planSearch=Z.ai", url).href;
      await page.goto(retryURL);
      await page.locator("#loadError").waitFor();
      assert.equal(await page.locator("[data-skeleton]:visible").count(), 0);
      await page.getByRole("button", { name: "Retry" }).click();
      await page.locator("#planBody .catalog-value a").first().waitFor();
      assert.equal(await page.locator("#planSearch").inputValue(), "Z.ai");
      await page.close();
    }
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("requestfailed", (request) => {
        // A navigation may cancel pending tab icons or font loads.
        if (
          (new URL(request.url()).pathname.endsWith("/favicon.svg") ||
            request.resourceType() === "font") &&
          request.failure()?.errorText === "net::ERR_ABORTED"
        )
          return;
        errors.push(
          `${request.failure()?.errorText} for ${request.url()} while on ${page.url()}`,
        );
      });
      const response = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/data.json",
      );
      // The home page answers the budget question; Compare keeps its own route.
      await page.goto(url);
      const dataset: IndexData = await (await response).json();
      await page.locator("#decidePick .shelf-label").waitFor();
      assert(await page.locator("#decide").isVisible());
      assert(await page.locator("#compare").isHidden());
      assert.equal(await page.locator("#decideBudget").inputValue(), "200");
      assert.match(await page.title(), /Pick an AI coding plan by budget/);
      await page.goto(new URL("compare/", url).href);
      await page
        .locator("#chart .chart-series")
        .first()
        .waitFor({ state: "attached" });
      assert.equal(
        await page.locator("#chart .chart-series").count(),
        dataset.comparisons.premium.length,
      );
      // Compare the actual mobile and desktop reading order, including keyboard disclosure.
      assert.equal(await page.locator("#overviewBars").count(), 0);
      assert(await page.locator("#scorePanel").isVisible());
      assert.equal(
        await page.locator("#plotValue").inputValue(),
        "subscriptionCost",
      );
      assert.equal(
        await page.locator("#plotBenchmark").inputValue(),
        "frontier",
      );
      await page.locator("#plotBenchmark").selectOption("codingIndex");
      assert(await page.locator("#scoreReadout").isHidden());
      await page
        .locator('.rank-plan[data-score-plan="ChatGPT Pro 200"]')
        .click();
      assert.match(
        await page.locator("#scoreFigure").innerText(),
        /Coding Index points/,
      );
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /Index components/,
      );
      assert.equal(
        await page.locator(".score-dot:not(.variant-dot)").count(),
        4,
        "every premium plan has a headline dot, Claude Ultra on Opus 5.6",
      );
      assert.match(
        await page
          .locator('[data-model-plan="ChatGPT Pro 200"] option:checked')
          .innerText(),
        /Astra/,
      );
      assert.match(
        await page
          .locator('[data-effort-plan="ChatGPT Pro 200"] option:checked')
          .innerText(),
        /High/,
      );
      assert.match(
        await page
          .locator('[data-model-plan="Claude Ultra"] option:checked')
          .innerText(),
        /Opus 5.6/,
      );
      assert.match(
        await page
          .locator('[data-effort-plan="Claude Ultra"] option:checked')
          .innerText(),
        /High/,
      );
      // Choosing another indexed model moves Claude's dot to it.
      const withFable = new URL(page.url());
      withFable.searchParams.set(
        "runs",
        JSON.stringify([["Claude Ultra", "Fable 5.2", "High"]]),
      );
      await page.goto(withFable.href);
      await page.locator(".score-label").first().waitFor();
      const claudeScore = page.locator(
        '.score-label[data-score-plan="Claude Ultra"]',
      );
      assert(await claudeScore.isVisible());
      await claudeScore.focus();
      await page.keyboard.press("Enter");
      if (width <= 390) {
        const legend = page.locator(
          '.score-mobile-legend [data-score-plan="Claude Ultra"]',
        );
        assert(await legend.isVisible());
        await legend.click();
        assert.equal(await legend.getAttribute("aria-pressed"), "true");
        assert((await legend.boundingBox())!.height >= 44);
      }
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /Claude Ultra[\s\S]*58 pts[\s\S]*\$0.63[\s\S]*Modeled estimate/,
      );
      assert.equal(
        await page.locator(".score-axis-guide:not(.is-preview)").count(),
        1,
      );
      assert.match(
        (await page.locator(".score-y-tag").innerText()) +
          " " +
          (await page.locator(".score-x-tag").innerText()),
        /\d/,
      );
      const calculation = page
        .locator(".selected-calculation")
        .filter({ hasText: "Calculation & sources for this plan" });
      await calculation.locator("summary").click();
      assert.match(
        await calculation.innerText(),
        /12×[\s\S]*2026-12-20[\s\S]*token mix[\s\S]*separate weekly limit/,
      );
      assert.equal(
        await calculation.locator("a").last().getAttribute("href"),
        "https://claude.com/pricing",
      );
      await page.reload();
      await claudeScore.waitFor();
      assert.equal(await claudeScore.getAttribute("aria-pressed"), "true");
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /Fable 5.2 · High/,
      );
      await page.locator("#scoreOptions > summary").click();
      await page.locator("#plotValue").selectOption("attemptCost");
      assert.equal(
        await page.locator(".score-dot:not(.variant-dot)").count(),
        4,
      );
      assert.match(
        await page
          .locator('[data-model-plan="ChatGPT Pro 200"] option:checked')
          .innerText(),
        /Astra/,
      );
      assert.match(
        await page
          .locator('[data-effort-plan="ChatGPT Pro 200"] option:checked')
          .innerText(),
        /High/,
      );
      await page.locator("#plotValue").selectOption("subscriptionCost");
      assert.equal(await page.locator(".score-recovery").count(), 0);
      assert.equal(await page.locator(".score-without-cost").count(), 0);
      await page
        .locator('[data-effort-plan="Claude Ultra"]')
        .selectOption("Xhigh");
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /\$1.3[\s\S]*Xhigh effort/,
      );
      await page.reload();
      await page.locator(".score-label").first().waitFor();
      assert.equal(
        await page.locator('[data-effort-plan="Claude Ultra"]').inputValue(),
        "Xhigh",
      );
      // A genuinely missing per-benchmark API cost still has no invented x-coordinate.
      await page.locator("#scoreOptions > summary").click();
      await page.locator("#plotBenchmark").selectOption("atlas");
      assert.equal(
        await page.locator(".score-dot:not(.variant-dot)").count(),
        0,
      );
      assert.match(await page.locator("#scoreReadout").innerText(), /Unknown/);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      // The established frontier regression cases use their original benchmark.
      await page.goto(legacyCompare.href);
      await page.locator(".score-area:not(.sk-grid)").waitFor();
      assert(
        !(await page
          .locator("#scoreOptions")
          .evaluate((el) => el instanceof HTMLDetailsElement && el.open)),
        "secondary settings start collapsed",
      );
      assert(await page.locator(".estimate-evidence").isVisible());
      assert.equal(
        await page.locator(".frontier-line,.frontier-legend").count(),
        0,
        "no recommendation-like decoration on estimated costs",
      );
      assert(await page.locator(".selected-tradeoffs").isVisible());
      if (width <= 390)
        assert(
          (await page.locator(".score-area").boundingBox())!.y < 640,
          "chart appears before secondary setup",
        );
      const initialCost = Number(
        (await page.locator(".score-facts dd").nth(1).innerText())
          .replace(/[≈$,\s]/g, "")
          // Two usage sources make this a range; compare its cautious end.
          .split("–")
          .at(-1),
      );
      if (!(await page.locator("#scoreScenario").isVisible()))
        await page.locator("#scoreOptions > summary").click();
      await page.locator("#scoreScenario").click();
      await page.locator("#useShare").evaluate((input) => {
        if (!(input instanceof HTMLInputElement))
          throw Error("Expected allowance slider");
        input.value = "50";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.locator("#scenarioDialog button").click();
      assert.equal(await page.locator("#scoreScenario").textContent(), "50%");
      const reducedUseCost = Number(
        (await page.locator(".score-facts dd").nth(1).innerText())
          .replace(/[≈$,\s]/g, "")
          // Two usage sources make this a range; compare its cautious end.
          .split("–")
          .at(-1),
      );
      assert(
        Math.abs(reducedUseCost / initialCost - 2) < 0.01,
        "half the usage doubles subscription cost per attempt",
      );
      await page.reload();
      await page.locator(".score-facts").waitFor();
      assert.equal(await page.locator("#scoreScenario").textContent(), "50%");
      await page.locator(".selected-calculation summary").click();
      assert(await page.locator(".selected-calculation a").first().isVisible());
      if (!(await page.locator("#scoreScenario").isVisible()))
        await page.locator("#scoreOptions > summary").click();
      await page.locator("#scoreScenario").click();
      await page.locator("#useShare").evaluate((input) => {
        if (!(input instanceof HTMLInputElement))
          throw Error("Expected allowance slider");
        input.value = "100";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.locator("#scenarioDialog button").click();

      await page.locator("#showValues").click();
      assert(await page.locator("#featuredChart").isVisible());
      const evidence = page.locator(".usage-evidence").first();
      assert(!(await evidence.locator(".chart-series-evidence").isVisible()));
      await evidence.locator("summary").focus();
      await page.keyboard.press("Enter");
      assert(
        await evidence.locator(".chart-series-evidence a").first().isVisible(),
      );
      await page.keyboard.press("Enter");
      assert(!(await evidence.locator(".chart-series-evidence").isVisible()));
      await page.locator("#showScorePlot").click();
      assert(await page.locator("#scorePanel").isVisible());
      assert(!(await page.locator("#featuredChart").isVisible()));
      if (width <= 390) {
        const key = page.locator(".score-key button[data-score-plan]");
        assert.equal(await key.count(), dataset.comparisons.premium.length);
        await page
          .locator('.rank-plan[data-score-plan="Claude Ultra"]')
          .click();
        assert.match(
          await page.locator("#scoreReadout strong").innerText(),
          /Claude Ultra/,
        );
        assert.equal(
          await page
            .locator('.rank-plan[data-score-plan="Claude Ultra"]')
            .getAttribute("aria-pressed"),
          "true",
        );
        assert.match(
          await page.locator(".selected-tradeoffs").innerText(),
          /Claude Code web/,
        );
        assert.match(
          await page
            .locator(".comparison-table thead .selected-plan-column")
            .innerText(),
          /Claude Ultra/,
        );
        assert.match(
          await page.locator(".estimate-evidence").innerText(),
          /Modeled estimate/,
        );
        assert.equal(
          await page.locator(".frontier-readout").count(),
          0,
          "estimated costs do not imply a recommendation",
        );
      }
      const selectedName = await page
        .locator("#scoreReadout > strong")
        .textContent();
      await page.reload();
      await page
        .locator("#scoreFigure .score-pin")
        .first()
        .waitFor({ state: "attached" });
      assert.equal(
        await page.locator("#scoreReadout > strong").textContent(),
        selectedName,
      );
      assert(
        (
          await page
            .locator(".comparison-table thead .selected-plan-column")
            .textContent()
        )?.includes(selectedName ?? ""),
      );
      assert(await page.locator("#scorePanel").isVisible());
      await page.locator("#showValues").click();
      assert(await page.locator("#featuredChart").isVisible());
      assert(!(await page.locator("#scorePanel").isVisible()));
      if (width <= 390) {
        const scroll = page.locator(".comparison-scroll");
        const first = page.locator(".comparison-table tbody th").first();
        const before = await first.boundingBox();
        await scroll.focus();
        await page.keyboard.press("ArrowRight");
        await page.waitForFunction(
          () =>
            (document.querySelector(".comparison-scroll")?.scrollLeft ?? 0) > 0,
        );
        assert(
          Math.abs((await first.boundingBox())!.x - before!.x) < 1,
          "feature names stay fixed while scrolling",
        );
        await scroll.evaluate((el) =>
          el.scrollTo({ left: el.scrollWidth, behavior: "instant" }),
        );
        const last = await page
          .locator(".comparison-table thead th")
          .last()
          .boundingBox();
        assert(last && last.x + last.width <= width, "last plan is reachable");
      }

      assert.equal(
        await page
          .locator("#scoreFigure .score-dot:not(.variant-dot) .score-pin")
          .count(),
        dataset.comparisons.premium.length,
      );
      assert.equal(
        await page
          .locator(
            '#plotValue option[value="multiple"],#budgetMetric option[value="multiple"]',
          )
          .count(),
        0,
      );
      await page.goto(new URL("compare/?x=multiple", url).href);
      await page.waitForURL((u) => u.searchParams.get("x") === "value");
      assert.equal(await page.locator("#plotValue").inputValue(), "value");
      assert.match(
        (await page
          .locator("#chart .chart-series-value")
          .first()
          .textContent()) ?? "",
        /\$3,686–\$4,074/,
      );
      await page.goto(new URL("compare/", url).href);
      await page.waitForFunction(
        () => !document.documentElement.hasAttribute("data-load"),
      );
      for (const colorScheme of ["dark", "light"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.waitForFunction(
          (theme) => document.documentElement.dataset.theme === theme,
          colorScheme,
        );
        const selects = await page.locator("select").evaluateAll((elements) =>
          elements.map((el) => {
            const style = getComputedStyle(el);
            return {
              id: el.id,
              image: style.backgroundImage,
              repeat: style.backgroundRepeat,
            };
          }),
        );
        for (const select of selects) {
          assert.match(
            select.image,
            /image\/svg/,
            select.id + " dropdown arrow in " + colorScheme,
          );
          assert.equal(
            select.repeat,
            "no-repeat",
            select.id + " dropdown arrow in " + colorScheme,
          );
        }
      }
      await page.locator("#chooseFeatured").click();
      const search = page.locator("#compareSearch");
      for (const [query, expected] of [
        ["muse code", ["Muse Code Everyday", "Muse Code Maximum"]],
        ["zai", ["Z.ai Coding Lite", "Z.ai Coding Team Premium"]],
        [
          "qwen",
          [
            "Qwen Token Plan Lite",
            "Qwen Token Plan Pro",
            "Qwen Token Plan Team Max",
          ],
        ],
        [
          "deepseek",
          ["DeepRelay Base", "OpenCode Go", "Qwen Token Plan Standard"],
        ],
      ] as const) {
        await search.fill(query);
        const matches = await page
          .locator("[data-compare-pick]")
          .evaluateAll((inputs) =>
            inputs.map((input) => input.dataset.comparePick),
          );
        for (const name of expected)
          assert(matches.includes(name), query + " should find " + name);
      }
      await search.fill("");
      const additions = ["ChatGPT Pro 100", "Claude Max"];
      const chartBeforePicking = await page
        .locator(".score-area")
        .elementHandle();
      assert(chartBeforePicking);
      for (const name of additions)
        await page.locator('[data-compare-pick="' + name + '"]').click();
      assert.equal(
        await page.locator("#comparePickerRows input:enabled").count(),
        0,
      );
      assert.match(
        await page.locator("#comparePickerStatus").innerText(),
        /6 of 6 selected/,
      );
      await page.locator('[data-picker-remove="Claude Max"]').click();
      await page.locator('[data-compare-pick="Claude Max"]').click();
      assert(
        await chartBeforePicking.evaluate((element) => element.isConnected),
        "picker changes must not rebuild the hidden chart",
      );
      await page.locator("#planCompareDialog .dialog-bottom button").click();
      await page.waitForURL((url) => !url.searchParams.has("picker"));
      assert(
        !(await chartBeforePicking.evaluate((element) => element.isConnected)),
        "closing the picker applies the comparison once",
      );
      const six = [...dataset.comparisons.premium, ...additions];
      assert.deepEqual(
        await page.locator("#chart .chart-plan b").allTextContents(),
        six,
      );
      const sixLink = new URL(page.url());
      assert.deepEqual(sixLink.searchParams.getAll("plans"), six);
      await page.reload();
      await page.locator('#planCompareGrid[data-count="6"]').waitFor();
      assert.deepEqual(
        await page.locator(".compare-plan-head h3").allTextContents(),
        six,
      );
      assert.equal(await page.locator("#chart .chart-series").count(), 6);
      assert.equal(
        await page.locator(".score-label, .score-gaps li").count(),
        6,
      );
      assert.equal(
        await page
          .locator(".compare-row")
          .first()
          .locator(".compare-cell")
          .count(),
        6,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.locator("#featuredStarter").click();
      assert.equal(
        await page.locator("#chart .chart-series").count(),
        dataset.comparisons.starter.length,
      );
      await page.locator('.section-tabs a[data-route="plans"]').click();
      await page.locator("#budgetMax").fill("20");
      const fees = await page
        .locator("#planBody tr .num")
        .evaluateAll((cells) =>
          cells.map((cell) => Number(cell.dataset.sortValue)),
        );
      assert(fees.length && fees.every((f) => f <= 20));
      assert.equal(
        await page.locator('.section-tabs a[data-route="budget"]').count(),
        0,
      );
      await page
        .locator('#planViews [aria-controls="workloadRankings"]')
        .click();
      await page
        .locator("#budgetExplorerRows tr:visible:not([data-skeleton])")
        .first()
        .waitFor();
      const matchingBudgetCount = () =>
        page.waitForFunction(
          () =>
            document.querySelectorAll("#budgetExplorerRows tr").length ===
            Number.parseInt(
              document.getElementById("budgetResultSummary")?.textContent ?? "",
              10,
            ),
        );
      await matchingBudgetCount();
      await page.locator("#planSearch").fill("ChatGPT");
      await matchingBudgetCount();
      assert.match(
        await page.locator("#budgetExplorerRows").innerText(),
        /ChatGPT/,
      );
      await page.locator("#budgetMetric").selectOption("intelligence");
      await page.locator("#budgetDirection").click();
      const shared = new URL(page.url());
      assert.equal(shared.pathname, "/plans/");
      assert.equal(shared.searchParams.get("planSearch"), "ChatGPT");
      assert.deepEqual(
        shared.searchParams.getAll("plans"),
        dataset.comparisons.starter,
      );
      await page.reload();
      await page
        .locator("#budgetExplorerRows tr:not([data-skeleton])")
        .first()
        .waitFor();
      assert.equal(await page.locator("#planSearch").inputValue(), "ChatGPT");
      assert.equal(
        await page.locator("#budgetMetric").inputValue(),
        "intelligence",
      );
      assert.equal(
        await page.locator("#budgetDirection").getAttribute("value"),
        "asc",
      );
      assert.equal(shared.searchParams.get("view"), "workloads");
      assert.equal(await page.locator("#budgetMax").inputValue(), "20");
      assert.equal(
        await page.locator("#budgetExplorerRows tr:visible").count(),
        dataset.capacity.filter(
          (r) =>
            (r.high ?? 0) > 0 &&
            r.price != null &&
            r.price <= 20 &&
            r.plan.includes("ChatGPT") &&
            (!r.historicalSnapshot || r.id === "sol"),
        ).length,
      );

      await page.locator('.section-tabs a[data-route="rates"]').click();
      await page.waitForURL("**/models/**");
      await page
        .locator("#overviewBody tr:visible:not([data-skeleton])")
        .first()
        .waitFor();
      await page.goBack();
      await page.waitForURL(shared.href);
      await page
        .locator("#budgetExplorerRows tr:visible:not([data-skeleton])")
        .first()
        .waitFor();
      await page.goto(
        new URL(
          "budget/?budgetMax=25&budgetQuery=Claude&budgetMetric=tasks&direction=asc",
          url,
        ).href,
      );
      await page.waitForURL(
        (u) =>
          u.pathname === "/plans/" &&
          u.searchParams.get("view") === "workloads" &&
          u.searchParams.get("planSearch") === "Claude",
      );
      await page.waitForFunction(
        () => !document.documentElement.hasAttribute("data-load"),
      );
      assert.equal(await page.locator("#budgetMax").inputValue(), "25");
      assert.equal(await page.locator("#budgetMetric").inputValue(), "tasks");
      assert.equal(
        await page.locator("#budgetDirection").getAttribute("value"),
        "asc",
      );
      await page.goto(new URL("models/?overviewQuery=GPT-6.2+Sol", url).href);
      const high = page.locator("#overviewBody tr:visible").filter({
        has: page
          .locator('td[data-label="Effort"]')
          .filter({ hasText: /^High$/ }),
      });
      const low = page.locator("#overviewBody tr:visible").filter({
        has: page
          .locator('td[data-label="Effort"]')
          .filter({ hasText: /^Low$/ }),
      });
      await high.waitFor();
      assert.equal(await high.locator("td").nth(5).innerText(), "72.0%");
      assert.equal(await low.locator("td").nth(5).innerText(), "—");
      await high.locator("summary").click();
      await high.locator('[data-model-plan="ChatGPT Pro 200"]').click();
      await page.waitForURL(
        (u) =>
          u.pathname === "/plans/" &&
          u.searchParams.get("planSearch") === "ChatGPT Pro 200",
      );
      await page.locator("#planBody .catalog-detail[open]").waitFor();
      assert.equal(await page.locator("#planBody tr:visible").count(), 1);
      assert.equal(
        await page.locator("#planBody .catalog-plan-name").innerText(),
        "ChatGPT Pro 200",
      );
      await page.goto(new URL("models/?modelSearch=GPT-6.2+Sol", url).href);
      await page
        .locator("#modelBody tr:visible:not([data-skeleton])")
        .first()
        .waitFor();
      await page.goto(new URL("#repositoryPanel", url).href);
      await page.locator("#repositoryBenchmark").selectOption("deepswe");
      await page
        .locator("#repositoryPanel input[type=search]")
        .fill("GPT-6 Astra High");
      assert.match(
        await page.locator("#repositoryBody tr:visible").first().innerText(),
        /GPT-6 Astra/,
      );
      assert.equal(new URL(page.url()).searchParams.get("view"), "repository");
      await page.reload();
      await page
        .locator("#repositoryBody tr:visible:not([data-skeleton])")
        .first()
        .waitFor();
      assert.equal(
        await page.locator("#repositoryBenchmark").inputValue(),
        "deepswe",
      );
      assert.equal(
        await page.locator("#repositoryPanel input[type=search]").inputValue(),
        "GPT-6 Astra High",
      );
      assert.equal(
        await page.locator("time").first().getAttribute("datetime"),
        dataset.updated,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      // Unknown allowance caps no longer remove valid plans from shared selections.
      const sharedPlans = new URL("plans/", url);
      sharedPlans.searchParams.set("planBodyPage", "3");
      sharedPlans.searchParams.append("plans", "Kiro Power");
      sharedPlans.searchParams.append("plans", "ChatGPT Plus");
      await page.goto(sharedPlans.href);
      await page.locator(".catalog-value a").first().waitFor();
      assert.deepEqual(new URL(page.url()).searchParams.getAll("plans"), [
        "Kiro Power",
        "ChatGPT Plus",
      ]);
      assert.equal(
        await page.locator("#planBody tr:visible .catalog-value a").count(),
        dataset.catalog.length,
      );
      assert.equal(
        await page
          .locator("#planBody")
          .getByText("Kiro Power", { exact: true })
          .count(),
        1,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      sharedPlans.searchParams.set("plans", "X / Cursor Ultra");
      await page.goto(sharedPlans.href);
      await page
        .locator("#selectedPlans .selected-plan-chip")
        .getByText("Grok Ultra", { exact: false })
        .first()
        .waitFor({ state: "attached" });
      assert.deepEqual(new URL(page.url()).searchParams.getAll("plans"), [
        "Grok Ultra",
      ]);
      sharedPlans.searchParams.set("plans", "Kiro Power");
      await page.goto(sharedPlans.href);
      await page
        .locator("#selectedPlans .selected-plan-chip")
        .waitFor({ state: "attached" });
      assert.equal(
        await page.locator("#selectedPlans .selected-plan-chip").count(),
        1,
      );

      // Explicit model/effort choices must survive reloads and must never fall
      // back to a different model or effort to manufacture a plotted point.
      await page.goto(
        legacyCompare.href.replace(
          "allowEffortEstimates=1",
          "allowEffortEstimates=0",
        ),
      );
      const model = (name: string) =>
        page.locator('[data-model-plan="' + name + '"]');
      const effort = (name: string) =>
        page.locator('[data-effort-plan="' + name + '"]');
      await model("Claude Ultra").waitFor({ state: "attached" });
      assert.equal(await page.locator(".score-model-card").count(), 4);
      assert.match(
        await page.locator("#scoreDirection").innerText(),
        /Top right is better/,
      );
      if (width <= 390) {
        await page.locator(".score-model-jump").focus();
        await page.keyboard.press("Enter");
      } else {
        const chartBox = await page.locator(".score-main").boundingBox();
        const editorBox = await page.locator(".score-models").boundingBox();
        assert(
          chartBox && editorBox && chartBox.x + chartBox.width <= editorBox.x,
          "the plot leads, with plan editing in the right rail",
        );
        await page
          .locator('.rank-plan[data-score-plan="ChatGPT Pro 200"]')
          .click();
        await model("ChatGPT Pro 200").focus();
      }
      assert.equal(
        await page.evaluate(
          () =>
            (document.activeElement as HTMLElement | null)?.dataset.modelPlan,
        ),
        "ChatGPT Pro 200",
      );
      await page
        .locator('.rank-plan[data-score-plan="ChatGPT Pro 200"]')
        .click();
      await model("ChatGPT Pro 200").selectOption("GPT-6.2 Sol");
      await effort("ChatGPT Pro 200").selectOption("Low");
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /GPT-6.2 Sol · Low effort/,
      );
      const lowRun = dataset.benchmarkCosts.find(
        (r) => r.model === "GPT-6.2 Sol" && r.effort === "Low",
      );
      assert.equal(
        await page.locator(".score-facts dd").first().innerText(),
        (lowRun?.pass?.toFixed(1) ?? "") + "%",
      );
      await effort("ChatGPT Pro 200").selectOption("High");
      assert.equal(
        await page
          .locator('.score-label[data-score-plan="ChatGPT Pro 200"]')
          .count(),
        1,
      );
      assert.match(
        (await page.locator("#scoreReadout").textContent()) ?? "",
        /GPT-6.2 Sol · High effort/,
      );
      assert.equal(
        await page.evaluate(
          () =>
            (document.activeElement as HTMLElement | null)?.dataset.effortPlan,
        ),
        "ChatGPT Pro 200",
      );
      await page.locator('.rank-plan[data-score-plan="Claude Ultra"]').click();
      await model("Claude Ultra").selectOption("Fable 5.2");
      await effort("Claude Ultra").selectOption("Xhigh");
      assert.equal(
        await page
          .locator('.score-label[data-score-plan="Claude Ultra"]')
          .count(),
        1,
      );
      assert.match(
        (await page.locator("#scoreReadout").textContent()) ?? "",
        /Fable 5.2 · Xhigh effort/,
      );
      assert.match(
        (await page.locator("#scoreReadout").textContent()) ?? "",
        /Modeled estimate/,
      );
      await page.reload();
      await model("Claude Ultra").waitFor({ state: "attached" });
      assert.equal(await model("Claude Ultra").inputValue(), "Fable 5.2");
      assert.equal(await effort("Claude Ultra").inputValue(), "Xhigh");
      assert.equal(await effort("ChatGPT Pro 200").inputValue(), "High");
      await page.locator("#scoreOptions > summary").click();
      await page.locator("#plotValue").selectOption("attemptCost");
      await page.locator('.score-key [data-score-plan="Claude Ultra"]').click();
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /Fable 5.2 · Xhigh effort/,
      );
      await page.locator("#plotBenchmark").selectOption("ramp");
      assert.equal(await model("Claude Ultra").inputValue(), "Fable 5.2");
      assert.equal(await effort("Claude Ultra").inputValue(), "Xhigh");
      assert.equal(await model("ChatGPT Pro 200").inputValue(), "GPT-6.2 Sol");
      assert.equal(await effort("ChatGPT Pro 200").inputValue(), "High");
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      // A single unavailable point still has usable controls and can recover.
      const single = new URL(
        "compare/?benchmark=frontier&allowEffortEstimates=0",
        url,
      );
      single.searchParams.set("plans", "Claude Ultra");
      single.searchParams.set("point", "Claude Ultra");
      single.searchParams.set(
        "runs",
        JSON.stringify([["Claude Ultra", "Fable 5.2", "High"]]),
      );
      await page.goto(single.href);
      await model("Claude Ultra").waitFor({ state: "attached" });
      assert.equal(await page.locator(".score-label").count(), 1);
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /Fable 5.2 · High effort/,
      );
      await page.locator('.rank-plan[data-score-plan="Claude Ultra"]').click();
      await model("Claude Ultra").selectOption("Fable 5.2");
      assert.equal(await effort("Claude Ultra").inputValue(), "");
      await effort("Claude Ultra").selectOption("Medium");
      assert.equal(await page.locator(".score-label").count(), 1);
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /Fable 5.2 · Medium effort/,
      );
      await page.locator('.rank-plan[data-score-plan="Claude Ultra"]').click();
      await model("Claude Ultra").selectOption("");
      assert.equal(new URL(page.url()).searchParams.get("runs"), null);
      single.searchParams.set(
        "runs",
        JSON.stringify([
          ["Claude Ultra", "unlisted model", "High"],
          ["unknown plan", "Opus 5.6", "Medium"],
        ]),
      );
      await page.goto(single.href);
      await model("Claude Ultra").waitFor({ state: "attached" });
      assert.equal(await model("Claude Ultra").inputValue(), "");
      assert.match(
        await model("Claude Ultra").locator("option:checked").innerText(),
        /Opus 5.6/,
      );
      // Strict mode hides the provisional Opus 5.6 allowance, so nothing plots.
      assert.equal(await page.locator(".score-label").count(), 0);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      // Regression: the reported Ramp + Astra/Fable link used to be a dead end.
      const reported = new URL("compare/", url);
      reported.searchParams.set("benchmark", "ramp");
      reported.searchParams.set("allowEffortEstimates", "0");
      const choices = [
        ["ChatGPT Pro 200", "GPT-6.2 Sol", "High"],
        ["Claude Ultra", "Fable 5.2", "High"],
        ["Grok Ultra", "Grok 4.7", "High"],
        ["Google AI Ultra 20×", "Gemini 4 Neon", "High"],
      ];
      reported.searchParams.set("runs", JSON.stringify(choices));
      await page.goto(reported.href);
      await page.locator(".score-label").first().waitFor();
      // Grok now has a subscription estimate of its own, so all four runs
      // plot and no recovery prompt is needed.
      assert.equal(await page.locator(".score-area").count(), 1);
      assert.equal(await page.locator(".score-label").count(), 4);
      assert.equal(await page.locator(".score-recovery").count(), 0);
      assert.doesNotMatch(
        await model("Claude Ultra").locator("option:checked").innerText(),
        /unavailable/,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (!(await page.locator("#plotValue").isVisible()))
        await page.locator("#scoreOptions > summary").click();
      await page.locator("#plotValue").selectOption("attemptCost");
      assert.equal(await page.locator(".score-label").count(), 4);
      assert.equal(
        await page.locator("#scoreFigureTitle").innerText(),
        "Score vs API cost",
      );
      await page.locator('.rank-plan[data-score-plan="Claude Ultra"]').click();
      assert.match(
        await page.locator("#scoreReadout").innerText(),
        /Measured API \/ attempt/,
      );
      assert.equal(await page.locator("#scoreScenario").isVisible(), false);
      assert.equal(await model("Claude Ultra").inputValue(), "Fable 5.2");
      assert.equal(await model("ChatGPT Pro 200").inputValue(), "GPT-6.2 Sol");
      assert.equal(await page.locator("#plotBenchmark").inputValue(), "ramp");
      await page.reload();
      await page.locator(".score-label").first().waitFor();
      assert.equal(
        await page.locator("#plotValue").inputValue(),
        "attemptCost",
      );
      assert.equal(await model("Claude Ultra").inputValue(), "Fable 5.2");
      await page.goto(reported.href);
      await page.waitForFunction(
        () => !document.documentElement.hasAttribute("data-load"),
      );
      assert.equal(
        await page.locator("[data-score-benchmark]").count(),
        0,
        "fixed High runs cannot borrow another effort to recover costs",
      );
      await page
        .locator('.rank-plan[data-score-plan="ChatGPT Pro 200"]')
        .click();
      await model("ChatGPT Pro 200").selectOption("GPT-6.2 Sol");
      await effort("ChatGPT Pro 200").selectOption("Low");
      await page.locator("#plotBenchmark").selectOption("frontier");
      assert.equal(
        await page.locator("#plotValue").inputValue(),
        "subscriptionCost",
      );
      assert((await page.locator(".score-label").count()) > 0);
      assert.equal(await model("Claude Ultra").inputValue(), "Fable 5.2");
      assert.equal(await effort("Claude Ultra").inputValue(), "High");
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      // Kimi K3.1 Pro has a measured Kimi Pro ratio since 20 Dec 2026.
      await page.goto(
        new URL("compare/?benchmark=codingIndex&plans=Kimi+Pro", url).href,
      );
      await page.locator(".score-area").waitFor();
      assert(
        (await page
          .locator(".score-area button[data-point-key]")
          .filter({ hasText: "Kimi K3.1 Pro" })
          .count()) > 0,
        "Kimi K3.1 Pro plots on Kimi Pro",
      );
      // Mistral Vibe Pro plots from the reported $300 Vibe budget (provisional).
      await page.goto(
        new URL(
          "compare/?showLevels=1&benchmark=codingIndex&plans=Mistral+Vibe+Pro",
          url,
        ).href,
      );
      await page.locator(".score-area").waitFor();
      assert(
        (await page
          .locator(".score-area button[data-point-key]")
          .filter({ hasText: "Mistral Large 4" })
          .count()) > 0,
        "Mistral Large 4 plots on Mistral Vibe Pro",
      );
      // Vibe Max scales that budget by Mistral's published 5× Pro usage.
      await page.goto(
        new URL(
          "compare/?showLevels=1&benchmark=codingIndex&plans=Mistral+Vibe+Max",
          url,
        ).href,
      );
      await page.locator(".score-area").waitFor();
      assert(
        (await page
          .locator(".score-area button[data-point-key]")
          .filter({ hasText: "Mistral Large 4" })
          .count()) > 0,
        "Mistral Large 4 plots on Mistral Vibe Max",
      );
      // Pro and Max land on the same marks: each model is named once, the marks
      // show both plan colors and a caption says which plans share them.
      await page.goto(
        new URL(
          "compare/?showLevels=1&benchmark=terminal&plans=Mistral+Vibe+Pro&plans=Mistral+Vibe+Max",
          url,
        ).href,
      );
      await page.locator(".model-name").first().waitFor();
      const modelNames = await page
        .locator(".model-name:not(.is-level)")
        .allInnerTexts();
      assert(
        modelNames.some((name) => name.startsWith("Mistral 5 Flash")),
        "models are named on the chart without interaction",
      );
      assert.equal(
        new Set(modelNames).size,
        modelNames.length,
        "plans sharing a mark share one model name",
      );
      assert.match(
        await page.locator(".shared-marks").innerText(),
        /Mistral Vibe Max and Mistral Vibe Pro/,
      );
      assert.match(
        await page
          .locator(".score-pin")
          .first()
          .evaluate((pin) => getComputedStyle(pin).backgroundImage),
        /conic-gradient/,
        "a shared mark shows both plan colors",
      );
      await page.goto(
        new URL(
          "compare/?benchmark=codingIndex&plans=Mistral+Vibe+Pro&allowEffortEstimates=0",
          url,
        ).href,
      );
      await page.locator(".measured-results").waitFor();
      assert.equal(
        await page.locator(".score-area button[data-point-key]").count(),
        0,
        "the provisional Vibe budget hides when quota estimates are off",
      );
      // Restored subscriptions remain usable even when no dollar allowance is known.
      const emerging = new URL("compare/?benchmark=codingIndex", url);
      for (const name of [
        "Muse Code Power",
        "Synthetic Go",
        "MiniMax M Plan Go",
      ])
        emerging.searchParams.append("plans", name);
      emerging.searchParams.set(
        "runs",
        JSON.stringify([
          ["Muse Code Power", "Muse Wonder Full", "Max"],
          ["Synthetic Go", "Kimi K3.1 Pro", "Max"],
        ]),
      );
      await page.goto(emerging.href);
      await page.locator(".measured-results").waitFor();
      assert.equal(
        await page.locator("#plotBenchmark").inputValue(),
        "codingIndex",
      );
      assert.equal(await page.locator(".score-area").count(), 0);
      assert.match(
        await page.locator(".measured-results").innerText(),
        /Muse Wonder Full[\s\S]*54 pts/,
      );
      assert.match(
        await page.locator(".measured-results").innerText(),
        /Kimi K3.1 Pro[\s\S]*49 pts/,
      );
      assert.match(
        await page.locator(".measured-results").innerText(),
        /result in this snapshot/,
      );
      await page
        .locator(".measured-results details")
        .first()
        .locator("summary")
        .click();
      assert.match(
        await page.locator(".measured-results details").first().innerText(),
        /FrontierCode-AA 2.0: 35[\s\S]*Terminal-Bench 4.1: 60[\s\S]*SWE-Atlas-QnA-AA: 69/,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.locator('[data-score-recover="attemptCost"]').click();
      assert.equal(
        await model("Muse Code Power").inputValue(),
        "Muse Wonder Full",
      );
      assert.equal(
        await page
          .locator('.score-label[data-score-plan="Muse Code Power"]')
          .count(),
        0,
        "no invented API cost for Wonder Full",
      );
      await page.reload();
      await model("Muse Code Power").waitFor({ state: "attached" });
      assert.equal(
        await model("Muse Code Power").inputValue(),
        "Muse Wonder Full",
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log("Verified the static website over HTTP on mobile and desktop.");
  } finally {
    server.kill();
  }
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      offline: true,
      viewport: { width, height: 850 },
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    if (standaloneHTML !== null)
      await page.route("http://standalone.invalid/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "text/html",
          body: standaloneHTML,
        }),
      );
    await page.goto(
      standaloneHTTP ? "http://standalone.invalid/compare/" : file.href,
    );
    if (await page.evaluate(() => data.updated === "2026-11-30")) {
      assert.equal(await page.locator("#plotValue").inputValue(), "turns");
      assert.match(
        (await page.locator(".score-x-title").textContent()) ?? "",
        /Estimated T3 turns per month/,
      );
      assert.equal(await page.locator("#plotEffort,#usageEffort").count(), 0);
      assert.equal(await page.locator(".score-label").count(), 4);
      assert.equal(await page.locator(".unscored-axis").count(), 0);
      assert.deepEqual(
        await page.evaluate(() =>
          scorePoints.map((p) => [p.effort, p.xEffort]),
        ),
        [
          ["High", "Medium"],
          ["High", "Xhigh"],
          ["High", "Medium"],
          ["High", "Medium"],
        ],
      );
      assert.match(
        (await page.locator(".point-effort").first().textContent()) ?? "",
        /Score High · Turns Medium/,
      );
      assert.equal(await page.locator("#plotBenchmark").inputValue(), "ramp");
      assert.equal(await page.locator("#chart .chart-turn-cost a").count(), 4);
      if (await page.locator("#showScorePlot").isVisible())
        await page.locator("#showScorePlot").click();
      await page.locator("#plotValue").selectOption("fee");
      assert.deepEqual(
        await page.evaluate(() => scorePoints.map((p) => p.score)),
        [73.4, 64.4, 76.2, 67.8],
      );
      await page.locator("#plotBenchmark").selectOption("deepswe");
      assert.equal(
        await page.locator(".score-label,.score-gaps li").count(),
        4,
      );
      const deep = await page.evaluate(() => {
        const score = (model: string, effort: string) =>
          plotScore({ model, effort }, "deepswe").score;
        return [
          score("GPT-6 Astra", "High"),
          score("GPT-6.2 Astra", "High"),
          score("Kimi K3", "High"),
          score("Kimi K3", "Max"),
        ];
      });
      assert.equal(deep[0], (100 * 331) / 452);
      assert.equal(deep[1], undefined);
      assert.equal(deep[2], undefined);
      assert(Number.isFinite(deep[3]));
      await page.locator("#plotBenchmark").selectOption("ramp");
      assert(
        await page.locator('#plotValue option[value="perDollar"]').isDisabled(),
      );
      assert(
        await page.locator('#plotValue option[value="tasks"]').isDisabled(),
      );
      await page.locator("#plotBenchmark").selectOption("frontier");
      await page.locator("#plotValue").selectOption("turns");
      const chosen = () =>
        page.evaluate(() =>
          scorePoints.map((p) => [p.model, p.effort, p.valueEffort, p.low]),
        );
      const group = await chosen();
      assert.deepEqual(
        group.map((p) => p.slice(0, 2)),
        [
          ["GPT-6.2 Sol", "Medium"],
          ["Grok 4.7", "Xhigh"],
          ["Gemini 4 Neon", "Medium"],
          ["Opus 5.6", "Medium"],
        ],
      );
      assert(group.every((p) => p[2] === p[1] + " effort"));
      assert.equal(group[0][3], 3686 / 0.44348260000000006);
      assert.match(
        (await page.locator(".score-y-title").textContent()) ?? "",
        /\d+ model \/ level results/,
      );
      await page.evaluate(() =>
        setComparedPlans([
          "ChatGPT Pro 200",
          "Google AI Ultra 20×",
          "Claude Ultra",
        ]),
      );
      assert.deepEqual(
        (await chosen()).map((p) => p[1]),
        ["Medium", "Medium", "Medium"],
      );
      await page.evaluate(() =>
        setComparedPlans(["Grok Ultra", "Google AI Ultra 20×"]),
      );
      assert.deepEqual(
        (await chosen()).map((p) => p[1]),
        ["Xhigh", "Xhigh"],
      );
      await page.evaluate(() => setComparedPlans(premiumComparison));
      await page.locator("#plotBenchmark").selectOption("ramp");
      if (await page.locator("#showValues").isVisible())
        await page.locator("#showValues").click();
      const values = page
        .locator("#chart .chart-series")
        .filter({ hasText: "ChatGPT Pro 200" });
      const metric = page.locator("#metricSelect");
      await metric.selectOption({ label: "Estimated T3 turns per month" });
      assert.equal(await page.locator("#chart .chart-fill").count(), 4);
      const turnRows = await page
        .locator("#chart .chart-series")
        .allInnerTexts();
      for (const [i, pattern] of [
        /GPT-6.2 Sol.*Medium effort[\s\S]*≈ 8,300/,
        /Grok 4.7.*Xhigh effort[\s\S]*≈ 2,200/,
        /Gemini 4 Neon.*Medium effort[\s\S]*≈ 16,000/,
        /Opus 5.6.*Medium effort[\s\S]*≈ 14,000/,
      ].entries())
        assert.match(turnRows[i], pattern);
      await page.evaluate(() =>
        setComparedPlans([...premiumComparison, "Z.ai Coding Max"]),
      );
      await page.locator("#plotValue").selectOption("turns", { force: true });
      const zai = page
        .locator("#chart .chart-series")
        .filter({ hasText: "Z.ai Coding Max" });
      assert.match(
        (await zai.textContent()) ?? "",
        /GLM-5.4 · High effort.*T3 \$0.88.*1,700–3,400.*modeled token mix/,
      );
      const partial = page
        .locator(".score-gaps li")
        .filter({ hasText: "Z.ai Coding Max" });
      assert.match(
        (await partial.textContent()) ?? "",
        /No verified Ramp.*1,700–3,400 estimated T3 turns per month/,
      );
      assert.equal(await partial.locator(".unscored-axis").count(), 1);
      assert.equal(await page.locator(".score-label").count(), 4);
      assert.equal(await page.locator(".score-gaps li").count(), 1);
      const endpoints = await page.evaluate(() => {
        const row = data.capacity.find(
          (r) => r.id === "z-ai-coding-max-glm-5-4",
        );
        const scenario = budgetScenario(row!, "High");
        return plotAmounts(scenario, "ramp", "turns", 168);
      });
      assert.deepEqual(endpoints, [1492.1 / 0.8842972, 2984.2 / 0.8842972]);
      await page.evaluate(() => setComparedPlans(["Z.ai Coding Max"]));
      assert.match(
        (await partial.textContent()) ?? "",
        /1,700–3,400 estimated T3 turns/,
      );
      assert.equal(await page.locator(".score-label").count(), 0);
      await page.evaluate(() => setComparedPlans(premiumComparison));
      await metric.selectOption({
        label: "FrontierCode 2.0 full-credit equivalents",
      });
      assert.match(
        await values.innerText(),
        /≈ 3,300[\s\S]*\$0\.41 \/ attempt[\s\S]*33.4% rubric score/,
      );
      const neon = page
        .locator("#chart .chart-series")
        .filter({ hasText: "Google AI Ultra 20×" });
      assert.match(
        await neon.innerText(),
        /Medium effort[\s\S]*≈ 1,500[\s\S]*\$2\.42 \/ attempt[\s\S]*36.9% rubric score/,
      );
      await page.evaluate(() => setComparedPlans(["Qwen Token Plan Standard"]));
      assert.equal(await page.locator("#chart .chart-fill").count(), 0);
      await page.evaluate(() => setComparedPlans(premiumComparison));
      if (await page.locator("#showScorePlot").isVisible())
        await page.locator("#showScorePlot").click();
      await page.locator("#plotBenchmark").selectOption("frontier");
      const checks = await page.evaluate(() => {
        const row = data.capacity.find((r) => r.id === "sol");
        const cap = data.capacity.find(
          (r) => r.plan === "OpenCode Go" && r.workloadModel === "Grok 4.7",
        );
        const medium = data.capacity.find(
          (r) =>
            r.plan === "ChatGPT Plus" &&
            r.workloadModel === "GPT-6.2 Sol" &&
            r.sampleEffort === "Medium",
        );
        return [
          budgetScenario(row!, "High").tasks === null,
          !!budgetScenario(row!, "Low").tasks,
          !!budgetScenario(cap!, "High").tasks,
          !!budgetScenario(medium!, "Medium").tasks,
          budgetScenario(medium!, "High").tasks === null,
          document.documentElement.scrollWidth <= innerWidth,
        ];
      });
      assert(checks.every(Boolean));
      await page.evaluate(() =>
        setComparedPlans([
          "ChatGPT Pro 100",
          "Claude Max",
          "Google AI Ultra 5×",
        ]),
      );
      await page.locator("#plotValue").selectOption("perDollar");
      assert.equal(await page.locator(".score-label:visible").count(), 3);
      const plot = await page.locator(".score-area").boundingBox();
      assert(plot && plot.height > 150);
      if (width > 1000)
        assert(plot.x > (await page.locator("#chart").boundingBox())!.x + 400);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.ATLAS_GRAPH_PREVIEW)
        await page.locator("#scoreFigure").screenshot({
          path: process.env.ATLAS_GRAPH_PREVIEW + "-" + width + ".png",
        });
    }
    if (width === 1440) {
      const indexChecks = await page.evaluate(() => {
        const muse = plotScore(
          { model: "Muse Wonder 1.0", effort: "Max" },
          "codingIndex",
        );
        const glm = plotScore(
          { model: "GLM-5.3 Flash", effort: "Max" },
          "codingIndex",
        );
        const mistral = plotScore(
          { model: "Mistral Large 4", effort: "High" },
          "codingIndex",
        );
        const missing = plotScore(
          { model: "Mistral Large 4", effort: "Low" },
          "codingIndex",
        );
        const atlas = plotScore(
          { model: "Muse Wonder Full", effort: "Max" },
          "atlas",
        );
        return {
          muse: [muse.score, muse.context],
          glm: [glm.score, glm.context],
          mistral: [mistral.score, mistral.cost],
          missing: Object.keys(missing).length,
          atlas: [atlas.score, atlas.cost],
          museModels: comparisonModels(planByName.get("Muse Code Power")!),
          mistralModels: comparisonModels(planByName.get("Mistral Vibe Pro")!),
        };
      });
      assert.deepEqual(indexChecks.muse, [44, "Muse Code"]);
      assert.deepEqual(
        indexChecks.glm,
        [37, "ZCode"],
        "never choose the higher-scoring alternate harness",
      );
      assert.deepEqual(indexChecks.mistral, [41, 1.34]);
      assert.equal(indexChecks.missing, 0, "never substitute another effort");
      assert.deepEqual(
        indexChecks.atlas,
        [69, null],
        "never substitute composite cost for one component",
      );
      assert(indexChecks.museModels.includes("Muse Spark 1.3"));
      assert(indexChecks.mistralModels.includes("Mistral Large 4"));
      const drift = await page.evaluate(() => {
        const original = JSON.stringify([...resolvedScoreChoices]);
        const previous = [$("plotBenchmark").value, $("plotValue").value];
        const changed = [];
        for (const benchmark of Object.keys(plotEvaluations))
          for (const axis of ["subscriptionCost", "attemptCost", "fee"]) {
            $("plotBenchmark").value = benchmark;
            $("plotValue").value = axis;
            renderChart();
            if (JSON.stringify([...resolvedScoreChoices]) !== original)
              changed.push([benchmark, axis]);
          }
        [$("plotBenchmark").value, $("plotValue").value] = previous;
        renderChart();
        return changed;
      });
      assert.deepEqual(
        drift,
        [],
        "Auto never changes models or effort to fill missing costs or benchmark results",
      );
      const costChecks = await page.evaluate(() => {
        const item: PlotInput = {
          model: "Fixture",
          row: { workloadModel: "Fixture", sampleEffort: "High" },
          effort: "High",
          value: [100, 200],
          benchmark: { model: "Fixture", effort: "High", fcTask: 2, pass: 60 },
        };
        const cost = () =>
          plotAmounts(item, "frontier", "subscriptionCost", 20);
        const baseline = cost();
        item.benchmark!.pass = 0;
        const zeroScore = cost(); // The cost of an attempt must not depend on success.
        item.benchmark!.pass = 60;
        item.value = [50, 100];
        const halfUse = cost();
        const free = plotAmounts(item, "frontier", "subscriptionCost", 0);
        item.effort = "Low";
        const mismatch = cost();
        item.effort = "High";
        item.row.taskCostComparable = false;
        const incompatible = cost();
        delete item.row.taskCostComparable;
        item.value = [0, 200];
        const unbounded = cost();
        item.value = [100, 200];
        item.benchmark!.fcTask = null;
        const missing = cost();
        const scale = subscriptionLogScale([[0.01, 1]]);
        return {
          baseline,
          zeroScore,
          halfUse,
          free,
          mismatch,
          incompatible,
          unbounded,
          missing,
          positions: [0.01, 0.1, 1].map(scale.position),
          ticks: scale.ticks.map((t) => t.value),
        };
      });
      assert.deepEqual(costChecks, {
        baseline: [0.2, 0.4],
        zeroScore: [0.2, 0.4],
        halfUse: [0.4, 0.8],
        free: null,
        mismatch: null,
        incompatible: null,
        unbounded: null,
        missing: null,
        positions: [0, 50, 100],
        ticks: [0.01, 0.1, 1],
      });
      const projections = await page.evaluate(() => {
        const previousShare = share;
        const rows = data.subscriptionProjections;
        const costs = rows.map((row) => {
          share = 1;
          const full = plotAmounts(
            budgetScenario(row!, "High"),
            "codingIndex",
            "subscriptionCost",
            row.price,
          )?.[0];
          share = 0.5;
          const half = plotAmounts(
            budgetScenario(row!, "High"),
            "codingIndex",
            "subscriptionCost",
            row.price,
          )?.[0];
          return {
            plan: row.plan,
            model: row.workloadModel || row.model,
            full,
            half,
            ratio: row.apiValueRatio,
            price: row.price,
            low: row.low,
            high: row.high,
            cross: row.crossCheck?.monthlyValue,
            fixed: row.fixedAllowance,
            sample: row.sampleEffort,
            apiCost: data.codingAgentIndex.find((run) => {
              const model = row.workloadModel || row.model || "";
              return (
                run.effort === "High" &&
                run.harness &&
                (run.model === model ||
                  run.model.replace(/^Claude\s+/i, "") === model)
              );
            })?.costPerTask,
          };
        });
        share = previousShare;
        return {
          costs,
          ledgerUnchanged: !data.capacity.some(
            (r: ComparableAllowance) =>
              r.projectionBasis === "subscription-value-ratio",
          ),
          wrongModel: scoreCandidates(planByName.get("Claude Ultra")!, {
            model: "Opus 5.6",
            effort: "High",
          }).rows.some(
            (r) =>
              r.projectionBasis === "subscription-value-ratio" &&
              (r.workloadModel === "Fable 5.2" || r.model === "Fable 5.2"),
          ),
        };
      });
      assert.deepEqual(
        [...new Set(projections.costs.map((r) => r.model))].sort(),
        [
          "Fable 5.2",
          "GPT-6 Luna",
          "GPT-6.1 Terra",
          "GPT-6.2 Astra",
          "GPT-6.2 Sol",
          "GPT-6.3 Astra",
          "Gemini 4 Carbon",
          "Gemini 4 Hydrogen",
          "Gemini 4 Neon",
          "Gemini Helium",
          "Grok 4.7",
          "Haiku 5.5",
          "Kimi K3",
          "Kimi K3.1 Pro",
          "Opus 5.5",
          "Opus 5.6",
          "Sonnet 5.5",
          "Sonnet 5.6",
        ],
      );
      for (const row of projections.costs) {
        assert.equal(row.fixed, false);
        assert.equal(
          row.sample,
          null,
          "a projection must not invent a measured effort",
        );
        if (row.apiCost == null) continue;
        assert(row.full !== undefined);
        // The range is bounded by the plan's own sourced ratio and, where one
        // exists, a second publisher's reading of the same plan. Nothing else.
        assert(row.ratio && row.price);
        const readings = [
          row.price * row.ratio,
          ...(row.cross ? [row.cross] : []),
        ];
        assert.equal(row.low, Math.min(...readings));
        assert.equal(row.high, Math.max(...readings));
        assert(
          Math.abs(row.full - (row.apiCost * row.price) / row.high) < 1e-10,
          row.plan + " " + row.model + " uses its own sourced readings",
        );
        assert.equal(
          row.half,
          row.full * 2,
          "partial use changes modeled cost too",
        );
      }
      assert.equal(projections.ledgerUnchanged, true);
      assert.equal(
        projections.wrongModel,
        false,
        "never transfer a ratio to another model",
      );
      const frontierChecks = await page.evaluate(() => {
        const p = (low: number, high: number, score: number) => ({
          low,
          high,
          score,
        });
        const states = (points: PointRange[]) =>
          tradeoffFrontier(points).map((r) => r.state);
        return {
          tradeoffs: states([p(1, 1, 50), p(2, 2, 60)]),
          dominated: states([p(1, 1, 60), p(2, 3, 50)]),
          sameScore: states([p(1, 1, 60), p(2, 2, 60)]),
          sameCost: states([p(1, 1, 50), p(1, 1, 60)]),
          exactTies: states([p(1, 1, 60), p(1, 1, 60)]),
          overlap: states([p(1, 3, 50), p(2, 4, 60)]),
          sameRanges: states([p(1, 3, 60), p(1, 3, 60)]),
          touching: states([p(1, 2, 60), p(2, 3, 60)]),
          containing: states([p(1, 9, 60), p(3, 4, 70)]),
          invalid: states([
            p(0, 0, 70),
            p(3, 2, 80),
            p(1, 1, NaN),
            p(2, Infinity, 60),
            p(1, 1, 50),
          ]),
          empty: states([]),
          single: states([p(1, 1, 60)]),
          unrounded: states([p(0.02001, 0.02001, 60), p(0.02002, 0.02002, 60)]),
        };
      });
      assert.deepEqual(frontierChecks, {
        tradeoffs: ["strong", "strong"],
        dominated: ["strong", "outperformed"],
        sameScore: ["strong", "outperformed"],
        sameCost: ["outperformed", "strong"],
        exactTies: ["strong", "strong"],
        overlap: ["uncertain", "strong"],
        sameRanges: ["uncertain", "uncertain"],
        touching: ["strong", "uncertain"],
        containing: ["uncertain", "strong"],
        invalid: [
          "unavailable",
          "unavailable",
          "unavailable",
          "unavailable",
          "uncompared",
        ],
        empty: [],
        single: ["uncompared"],
        unrounded: ["strong", "outperformed"],
      });
      const audit = await page.evaluate(() => {
        let combinations = 0;
        const failures = [];
        for (const plan of data.catalog) {
          usageMetric = stages.findIndex((stage) => stage.id === "base");
          renderChart([plan.name]);
          if (
            (planAllowanceRows(plan.name).some(
              (r) => (r.high ?? 0) > 0 && !r.historicalSnapshot,
            ) &&
              !document.querySelector("#chart .chart-fill")) ||
            !document.querySelector("#chart .chart-series-evidence a")
          )
            failures.push([plan.name, "missing included API value or source"]);
          const { rows, choice } = scoreCandidates(plan);
          const items = rows.map((row) => budgetScenario(row!, choice.effort));
          for (const evaluation of Object.keys(plotEvaluations)) {
            $("plotBenchmark").value = evaluation;
            for (const option of $("plotValue").options) {
              const metric = option.value;
              $("plotValue").value = metric;
              renderScoreFigure([plan]);
              if (metric === "value") {
                if (
                  scoreFigure.querySelectorAll(".monthly-value-row").length !==
                    1 ||
                  scoreFigure.querySelector(".score-dot")
                )
                  failures.push([
                    plan.name,
                    evaluation,
                    metric,
                    "invalid allowance view",
                  ]);
                combinations++;
                continue;
              }
              const price = plan.metered ? null : plan.price;
              const usable = items.filter((i) =>
                plotAmounts(i, evaluation, metric, price)?.every(
                  Number.isFinite,
                ),
              );
              const independent = ["turns", "turnCost", "value"].includes(
                metric,
              );
              const scored = items.filter((i) =>
                Number.isFinite(plotScore(i, evaluation).score),
              );
              const canPlot = usable.some((x) =>
                scored.some(
                  (y) =>
                    x.model === y.model &&
                    (independent || x.effort === y.effort),
                ),
              );
              if ($("plotValue").value !== metric || option.disabled)
                failures.push([
                  plan.name,
                  evaluation,
                  metric,
                  "axis changed or disabled",
                ]);
              if (scorePoints.length !== Number(canPlot))
                failures.push([plan.name, evaluation, metric, "pair coverage"]);
              for (const point of scorePoints) {
                const validY = scored.some(
                  (i) =>
                    i.model === point.model &&
                    i.effort === point.effort &&
                    plotScore(i, evaluation).score === point.score,
                );
                const validX = usable.some(
                  (i) =>
                    i.model === point.model &&
                    i.effort === point.xEffort &&
                    plotAmounts(i, evaluation, metric, price)?.every(
                      (n, k) => n === [point.low, point.high][k],
                    ),
                );
                if (
                  !validX ||
                  !validY ||
                  (!independent && point.effort !== point.xEffort)
                )
                  failures.push([
                    plan.name,
                    evaluation,
                    metric,
                    "incorrect coordinates",
                  ]);
              }
              if (
                !["subscriptionCost", "turnCost"].includes(metric) &&
                usable.length &&
                !scorePoints.length &&
                !scoreFigure.querySelector(".unscored-axis")
              )
                failures.push([
                  plan.name,
                  evaluation,
                  metric,
                  "missing horizontal value",
                ]);
              combinations++;
            }
          }
        }
        for (const row of budgetRows) {
          const item = budgetScenario(row);
          const mixedTransfer =
            $("allowEffortEstimates").checked &&
            row.sampleEfforts?.length &&
            "projectionBasis" in item.row &&
            "transferEffort" in item.row &&
            item.row.projectionBasis === "effort-transfer" &&
            item.row.transferEffort === row.sampleEfforts.join(" / ") &&
            item.row.workloadModel === row.workloadModel &&
            item.row.source === row.source;
          if (
            item.tasks &&
            ((!row.fixedAllowance &&
              item.effort !== row.sampleEffort &&
              !mixedTransfer &&
              // Credit allowances modeled from a token mix apply at every
              // effort, but only as a disclosed quota estimate.
              !(
                row.turnProjectionBasis === "token-mix" &&
                !row.sampleEffort &&
                $("allowEffortEstimates").checked
              ) &&
              !(
                "anchorId" in row &&
                "projectionBasis" in row &&
                row.projectionBasis === "shared-pool" &&
                $("allowEffortEstimates").checked &&
                data.capacity.some(
                  (a) =>
                    a.id === row.anchorId &&
                    a.plan === row.plan &&
                    a.low === row.low,
                )
              )) ||
              row.taskCostComparable === false ||
              !item.terminal?.costPerTrial)
          )
            failures.push([row.plan, row.model, "unmatched budget projection"]);
        }
        if (data.updated === "2026-11-30") {
          const mimo = data.capacity.find(
            (r) =>
              r.plan === "MiMo Token Plan Lite" && r.model === "MiMo V2.6 Pro",
          );
          const mimoResult = budgetScenario(mimo!);
          if (!Number.isFinite(mimoResult.intelligence) || mimoResult.tasks)
            failures.push(["MiMo score without sampled quota"]);
          const opencode = data.capacity.find(
            (r) =>
              r.plan === "OpenCode Go" && r.workloadModel === "DeepSeek V4 Pro",
          );
          const openResult = budgetScenario(opencode!);
          if (Number.isFinite(openResult.resolved) || openResult.tasks)
            failures.push(["OpenCode borrowed an unverified dated release"]);
          const flash = data.capacity.find(
            (r) =>
              r.plan === "DeepRelay Base" &&
              r.workloadModel === "DeepSeek V4.1 Flash 1017",
          );
          if (plotScore(budgetScenario(flash!, "High"), "ramp").score !== 60.8)
            failures.push(["Verified Flash 1017 Ramp row"]);
          if (
            Number.isFinite(
              plotScore(
                { model: "DeepSeek V4.1 Flash", effort: "High" },
                "ramp",
              ).score,
            )
          )
            failures.push(["Undated Flash borrowed a Ramp score"]);
          const warp = data.capacity.find(
            (r) => r.plan === "Warp Build" && r.workloadModel === "GPT-6.2 Sol",
          );
          if (!((budgetScenario(warp!, "Medium").tasks?.[0] ?? 0) > 0))
            failures.push(["Warp local inference balance"]);
        }
        return { combinations, failures };
      });
      assert.deepEqual(audit.failures, []);
      console.log(
        "Checked " +
          audit.combinations +
          " supported plan, benchmark and axis combinations across all efforts.",
      );
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Verified effort-matched estimates and unavailable states on mobile and desktop.",
  );
} finally {
  await browser.close();
}
