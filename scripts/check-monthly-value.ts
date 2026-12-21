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
      viewport: { width, height: 1000 },
      colorScheme: width === 1440 ? "light" : "dark",
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://value.invalid/**", (r) =>
      r.fulfill({ contentType: "text/html", body: html }),
    );
    await page.goto(
      "http://value.invalid/compare/?showLevels=1&x=value&benchmark=frontier",
    );
    assert.equal(await page.locator(".monthly-value-row").count(), 4);
    assert.equal(
      await page.locator(".score-dot,.level-trails,.score-models").count(),
      0,
      "no artificial benchmark coordinates",
    );
    assert.equal(await page.locator("#plotBenchmark").isVisible(), false);
    assert.equal(await page.locator("#plotScale").isVisible(), false);
    const select = page.locator('[data-monthly-plan="Claude Ultra"]');
    assert.equal(await select.inputValue(), "mixed:Fable 5.2");
    const claude = page.locator(".monthly-value-row").filter({ has: select });
    assert.match(await claude.innerText(), /\$8,300/);
    assert.match(await claude.innerText(), /Fable 5.2\s+\$2,400/);
    assert.match(await claude.innerText(), /Opus 5.5\s+\$5,900/);
    assert.match(await claude.innerText(), /50% of weekly quota/);
    assert.equal(await claude.locator(".monthly-value-segment").count(), 2);
    await select.selectOption("projection:Fable 5.2");
    assert.match(await claude.innerText(), /\$2,400/);
    assert.match(await claude.innerText(), /other half of the plan is unused/);
    await page.reload();
    assert.equal(
      await select.inputValue(),
      "projection:Fable 5.2",
      "scenario survives sharing/reload",
    );
    await select.selectOption("mixed:Fable 5.2");
    await page.locator("#scoreOptions > summary").click();
    await page.locator("#scoreScenario").click();
    await page.locator("#useShare").fill("50");
    await page.locator("#useShare").dispatchEvent("input");
    await page.locator("#scenarioDialog button").click();
    assert.match(await claude.innerText(), /\$4,150/);
    const restrictionRow = page
      .locator(".comparison-table tr")
      .filter({ hasText: "Model restrictions" });
    assert.doesNotMatch(
      await restrictionRow.innerText(),
      /Fable: at most 50% of weekly quota/,
    );
    const claudeHint = restrictionRow.locator("td [title]");
    assert.equal(
      await claudeHint.getAttribute("title"),
      "Fable: at most 50% of weekly quota",
    );
    assert.equal(
      await claudeHint.getAttribute("aria-label"),
      "Fable: at most 50% of weekly quota",
    );
    assert.equal(await claudeHint.innerText(), "See provider model limits");
    await page.locator(".compare-profile > summary").click();
    assert.match(
      await page.locator(".compare-profile").innerText(),
      /Fable: at most 50% of weekly quota/,
    );
    await page.locator("#scoreOptions > summary").click();
    await page.locator("#plotValue").selectOption("subscriptionCost");
    assert(await page.locator("#plotBenchmark").isVisible());
    assert(await page.locator("#showLevels").isVisible());
    const estimates = page.locator("#allowEffortEstimates");
    if (!(await estimates.isVisible()))
      await page.locator("#scoreOptions > summary").click();
    assert(await estimates.isVisible());
    assert((await page.locator(".point-toggle").count()) > 20);
    await estimates.uncheck();
    // Only ChatGPT Pro 200 has a measured GPT-6.3 Astra ratio; the scaled
    // tiers are provisional and stay hidden with estimates off.
    assert.deepEqual(
      await page.evaluate(() => [
        ...new Set(
          plottedScorePoints
            .filter((p) => p.model === "GPT-6.3 Astra")
            .map((p) => p.row.plan),
        ),
      ]),
      ["ChatGPT Pro 200"],
      "estimates off hides provisional GPT-6.3 Astra tiers on a cost axis",
    );
    await page.locator("#plotValue").selectOption("value");
    assert.equal(
      await page.locator("#allowEffortEstimates").isVisible(),
      false,
    );
    assert.equal(
      await page.locator("#allowEffortEstimates").isChecked(),
      false,
      "monthly-value keeps the stored estimates preference",
    );
    const proSelect = page.locator('[data-monthly-plan="ChatGPT Pro 200"]');
    assert(
      (await proSelect.locator("option").allTextContents()).some((label) =>
        label.includes("GPT-6.3 Astra"),
      ),
      "monthly-value still lists GPT-6.3 Astra when the hidden checkbox is off",
    );
    await page.locator("#plotValue").selectOption("subscriptionCost");
    assert.equal(
      await page.locator("#allowEffortEstimates").isChecked(),
      false,
    );
    assert(
      await page.evaluate(() =>
        plottedScorePoints
          .filter((p) => p.model === "GPT-6.3 Astra")
          .every((p) => p.row.plan === "ChatGPT Pro 200"),
      ),
      "stored estimates-off preference applies again on a cost axis",
    );
    await page.locator("#plotValue").selectOption("value");
    assert.equal(await select.inputValue(), "mixed:Fable 5.2");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "mobile overflow",
    );
    await page.screenshot({
      path: `outputs/monthly-value-${width}.png`,
      fullPage: true,
    });
    await page.evaluate(() => showGuideRoute("plans"));
    await page.locator("#planSearch").fill("");
    const claudePlan = page.locator("#planBody tr").filter({
      has: page.locator(".catalog-plan-name", { hasText: "Claude Ultra" }),
    });
    await claudePlan.waitFor();
    assert.doesNotMatch(
      await claudePlan.innerText(),
      /Fable: at most 50% of weekly quota/,
    );
    const summary = claudePlan.locator("summary");
    assert.equal(
      await summary.getAttribute("title"),
      "Fable: at most 50% of weekly quota",
    );
    assert.match(
      (await summary.getAttribute("aria-label")) || "",
      /Sources and terms\. Fable: at most 50% of weekly quota/,
    );
    await summary.click();
    assert.match(
      await claudePlan.innerText(),
      /Fable: at most 50% of weekly quota/,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Monthly allowance scenarios verified at " + width + "px");
  }
} finally {
  await browser.close();
}
