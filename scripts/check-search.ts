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
  for (const width of [320, 390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: width === 1440 ? "light" : "dark",
    });
    const errors: string[] = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://search.invalid/**", (route) =>
      route.fulfill({ contentType: "text/html", body: html }),
    );
    await page.goto("http://search.invalid/compare/");
    await page.locator("#featuredStarter").click();
    assert.deepEqual(await page.evaluate(() => comparedPlans), [
      "Claude Pro",
      "ChatGPT Plus",
      "Google AI Pro",
      "Grok Premium",
    ]);
    assert.match(
      await page.locator('[data-editor-plan="Grok Premium"]').innerText(),
      /\$30\/mo/,
    );
    await page.locator("#chooseFeatured").click();
    for (const query of ["opencode", "OPEN CODE", "open-code"]) {
      await page.locator("#compareSearch").fill(query);
      const names = await page
        .locator("#comparePickerRows [data-compare-pick]")
        .evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLInputElement).dataset.comparePick),
        );
      assert.deepEqual(names.slice(0, 2), ["OpenCode Go", "OpenCode Go Plus"]);
      assert(
        names.some((name) => name?.startsWith("Kimi")),
        "related tool matches remain discoverable after direct matches",
      );
    }
    await page.locator("#compareSearch").fill("OpenCode Go Plus");
    assert.equal(
      await page
        .locator("#comparePickerRows [data-compare-pick]")
        .first()
        .getAttribute("data-compare-pick"),
      "OpenCode Go Plus",
    );
    await page.locator("#compareSearch").fill("opencode");
    await page.locator("#compareSort").selectOption("high");
    assert.equal(
      await page
        .locator("#comparePickerRows [data-compare-pick]")
        .first()
        .getAttribute("data-compare-pick"),
      "OpenCode Go Plus",
      "fee sorts within relevance groups",
    );
    await page.locator("#compareSearch").fill("no-such-provider-123");
    assert.match(
      await page.locator("#comparePickerRows").innerText(),
      /No other plans/,
    );
    for (const name of ["Kimi", "OpenCode", "MiniMax", "Mistral", "Qwen"]) {
      await page.locator("#compareSearch").fill(name);
      const logo = page.locator("#comparePickerRows .provider-mark").first();
      assert(await logo.count(), `${name} has its brand mark`);
      await logo.evaluate((node: HTMLImageElement) => node.decode());
      assert(
        await logo.evaluate((node: HTMLImageElement) => node.naturalWidth > 0),
      );
    }
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "picker fits mobile",
    );
    await page.locator("#compareSearch").fill("opencode");
    if (width === 390)
      await page
        .locator("#planCompareDialog")
        .screenshot({ path: "/tmp/search-picker-mobile.png" });
    await page
      .locator("#planCompareDialog")
      .getByRole("button", { name: "Done", exact: true })
      .click();
    await page.evaluate(() => showGuideRoute("plans"));
    await page.locator("#planAgent").check();
    const personalPlans = await page.locator("#planBody").innerText();
    for (const name of [
      "ChatGPT Plus",
      "Grok Premium",
      "Kimi Pro",
      "Claude Pro",
    ])
      assert(personalPlans.includes(name), `${name} includes a personal agent`);
    for (const name of ["Grok Plus", "ChatGPT Go", "Muse Code", "Kimi Plus"])
      assert(!personalPlans.includes(name), `${name} is not mislabeled`);
    assert.deepEqual(
      await page
        .locator("#planCategory option")
        .evaluateAll((nodes) => nodes.map((n) => n.textContent)),
      [
        "All coding options",
        "AI company subscriptions",
        "Coding tools",
        "Model subscriptions",
      ],
      "pay-per-token APIs have no monthly fee, so the plan list omits them",
    );
    await page.locator("#planAgent").uncheck();
    await page.locator("#planCategory").selectOption("Model subscriptions");
    const modelPlans = await page.locator("#planBody").innerText();
    for (const name of ["Venice Max", "DeepRelay Plus", "Z.ai Coding Pro"])
      assert(modelPlans.includes(name), `${name} is a model subscription`);
    await page.locator("#planCategory").selectOption("");
    await page.locator("#planSearch").fill("Google AI");
    await page.locator("#planCloud").check();
    const googlePlans = await page.locator("#planBody").innerText();
    for (const name of [
      "Google AI Pro",
      "Google AI Ultra 5×",
      "Google AI Ultra 20×",
    ])
      assert(googlePlans.includes(name), `${name} passes hosted filter`);
    assert(!googlePlans.includes("Verify access"));
    assert.match(googlePlans, /Hosted/);
    assert.match(
      googlePlans,
      /Remote Agents included; eligible work accounts require admin enablement/,
    );
    await page.locator("#planCloud").uncheck();
    await page.locator("#planSearch").fill("Open Code");
    assert.match(
      await page.locator("#planBody tr").first().innerText(),
      /^OpenCode/,
    );
    await page.locator("#planSearch").fill("minimax");
    assert.match(
      await page.locator("#planBody tr").first().innerText(),
      /^MiniMax/,
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "catalog fits mobile",
    );
    const results = await page.evaluate(() => {
      // Hidden sections defer rendering until shown; search them all at once.
      for (const pane of document.querySelectorAll<HTMLElement>(
        ".workspace-pane",
      ))
        pane.hidden = false;
      $("planSearch").value = "opencode";
      renderBudgetExplorer();
      $("capSearch").value = "open-code";
      renderGuideCapacity();
      $("modelSearch").value = "gpt6.2";
      exactModel = "";
      renderModels();
      $("benchmarkSearch").value = "gpt 6.2";
      renderBenchmarkCosts();
      renderModelOverview();
      const plain = mobileTableStates.get("overviewBody")!;
      plain.plain!.search!.value = "gpt6.2";
      updatePlainGuideTable(plain);
      return {
        workload: $("budgetExplorerRows").querySelector("tr")?.textContent,
        allowance: $("capacityBody").querySelector("tr")?.textContent,
        prices: $("modelBody").querySelector("tr")?.textContent,
        costs: $("benchmarkBody").querySelector("tr")?.textContent,
        overview: plain.body.querySelector("tr:not([hidden])")?.textContent,
        unrelatedVersion: includes("GPT-6.2 Sol", "GPT-6.1 Sol High 52 points"),
      };
    });
    assert.match(results.workload!, /OpenCode/);
    assert.match(results.allowance!, /OpenCode/);
    assert.match(results.prices!, /GPT-6\.2/);
    assert.match(results.costs!, /GPT-6\.2/);
    assert.match(results.overview!, /GPT-6\.2/);
    assert.equal(
      results.unrelatedVersion,
      false,
      "model version stays intact instead of matching a score digit",
    );
    // Links from before the four categories keep working.
    await page.goto(
      "http://search.invalid/plans/?planCategory=Coding+%2B+personal+agent",
    );
    assert.equal(
      await page.locator("#planCategory").inputValue(),
      "AI company subscriptions",
    );
    assert(await page.locator("#planAgent").isChecked());
    await page.goto("http://search.invalid/plans/?planCategory=Coding+models");
    assert.equal(
      await page.locator("#planCategory").inputValue(),
      "Model subscriptions",
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Search relevance, punctuation, budget presets and local provider logos passed on mobile and desktop.",
  );
} finally {
  await browser.close();
}
