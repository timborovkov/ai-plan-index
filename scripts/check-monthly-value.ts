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
    await page.goto("http://value.invalid/compare/?x=value&benchmark=frontier");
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
    assert.match(await claude.innerText(), /\$9,662/);
    assert.match(await claude.innerText(), /Fable 5.2\s+\$2,820/);
    assert.match(await claude.innerText(), /Opus 5.5\s+\$6,842/);
    assert.match(await claude.innerText(), /50% of weekly quota/);
    assert.equal(await claude.locator(".monthly-value-segment").count(), 2);
    await select.selectOption("projection:Fable 5.2");
    assert.match(await claude.innerText(), /\$2,720/);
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
    assert.match(await claude.innerText(), /\$4,831/);
    assert.match(
      await page.locator(".comparison-table").innerText(),
      /Model restrictions[\s\S]*Fable: at most 50% of weekly quota/,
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
    assert.equal(
      await page.evaluate(
        () =>
          plottedScorePoints.filter((p) => p.model === "GPT-6.3 Astra").length,
      ),
      0,
      "estimates off still hides GPT-6.3 Astra on a cost axis",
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
    assert.equal(
      await page.evaluate(
        () =>
          plottedScorePoints.filter((p) => p.model === "GPT-6.3 Astra").length,
      ),
      0,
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
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Monthly allowance scenarios verified at " + width + "px");
  }
} finally {
  await browser.close();
}
