import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
// The budget answer must follow its disclosed rule on every benchmark, keep
// its state in the address, and never invent usage for an unknown allowance.
type Option = {
  plan: { name: string; price: number; billingUnit?: string };
  model: string;
  effort: string;
  score: number;
  tasks: [number, number] | null;
  unit: [number, number] | null;
  open: boolean | null;
};
type State = {
  budget: number;
  priority: string;
  options: Option[];
  top: number;
  pick?: Option;
  weak: Set<Option>;
};
declare function decideState(): State;
declare const comparedPlans: string[];
declare const decidePriorities: Record<string, { floor: number }>;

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
      colorScheme: width === 768 ? "dark" : "light",
    });
    const errors: string[] = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", (error) => errors.push(error.message));
    // The standalone file is one document; give each path its own section the
    // way the published routes do.
    await page.route("http://decide.invalid/**", (route) => {
      const section =
        new URL(route.request().url()).pathname
          .split("/")
          .filter(Boolean)
          .pop() || "decide";
      return route.fulfill({
        contentType: "text/html",
        body: html.replace(
          'data-section="compare"',
          'data-section="' + section + '"',
        ),
      });
    });
    await page.goto("http://decide.invalid/");
    assert.equal(
      await page.locator("html").getAttribute("data-section"),
      "decide",
      "the budget answer is the first page",
    );
    assert(await page.locator("#decide").isVisible());
    assert.equal(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
      true,
      "no horizontal overflow at " + width,
    );

    assert.equal(
      await page.locator("#decideBenchmark").inputValue(),
      "overall",
      "the blended score is the default, so no benchmark has to be chosen",
    );
    // Work is counted in benchmark tasks unless a visitor asks for T3 Code
    // turns, and every label follows the unit.
    assert.equal(await page.locator("#decideWork").inputValue(), "tasks");
    assert.match(
      await page.locator("#decidePick").innerText(),
      /per benchmark task[\s\S]*benchmark tasks a month/,
    );
    assert.doesNotMatch(
      await page.locator("#decideList").innerText(),
      /\bturns\b/,
    );
    await page.locator("#decideWork").selectOption("turns");
    assert.equal(new URL(page.url()).searchParams.get("work"), "turns");
    assert.match(
      await page.locator("#decidePick").innerText(),
      /per coding turn[\s\S]*coding turns a month/,
    );
    assert.doesNotMatch(
      await page.locator("#decideList").innerText(),
      /\btasks?\b/,
    );
    for (const [work, benchmark] of [
      ["tasks", "overall"],
      ["tasks", "frontier"],
      ["tasks", "codingIndex"],
      ["tasks", "terminal"],
      ["tasks", "intelligence51"],
      ["turns", "overall"],
      ["turns", "frontier"],
    ]) {
      await page.locator("#decideWork").selectOption(work);
      await page.locator("#decideBenchmark").selectOption(benchmark);
      for (const budget of [20, 50, 100, 200]) {
        await page.locator(`[data-budget="${budget}"]`).click();
        for (const priority of ["balanced", "capable", "volume"]) {
          await page.locator(`[data-priority="${priority}"]`).click();
          const result = await page.evaluate(() => {
            const state = decideState();
            const floor = decidePriorities[state.priority].floor;
            const priced = state.options.filter((o) => o.tasks);
            const aboveFloor = priced.filter(
              (o) => o.score >= state.top * floor - 1e-9,
            );
            // Single-benchmark outliers are passed over while anything else
            // clears the floor.
            const guarded = aboveFloor.filter((o) => !state.weak.has(o));
            const eligible = guarded.length ? guarded : aboveFloor;
            return {
              budget: state.budget,
              outlierPicked: Boolean(
                guarded.length && state.pick && state.weak.has(state.pick),
              ),
              pick: state.pick && {
                name: state.pick.plan.name,
                price: state.pick.plan.price,
                score: state.pick.score,
                work: state.pick.tasks
                  ? Math.sqrt(state.pick.tasks[0] * state.pick.tasks[1])
                  : null,
                seat: state.pick.plan.billingUnit === "seat",
              },
              bestWork: Math.max(
                -1,
                ...eligible.map((o) =>
                  o.tasks ? Math.sqrt(o.tasks[0] * o.tasks[1]) : -1,
                ),
              ),
              eligible: eligible.length,
              overBudget: state.options.filter(
                (o) => o.plan.price > state.budget,
              ).length,
              invented: state.options.filter(
                (o) =>
                  (o.tasks === null) !== (o.unit === null) ||
                  o.tasks?.some((n) => !Number.isFinite(n) || n <= 0),
              ).length,
              label: document.querySelector("#decidePick .shelf-label")
                ?.textContent,
              labelPlan: document
                .querySelector<HTMLElement>("#decidePick .shelf-label")
                ?.getAttribute("data-plan"),
              trades: [
                ...document.querySelectorAll<HTMLElement>(
                  "#decideTradeoffs .trade",
                ),
              ].map((card) => ({
                title: card.querySelector("h3")?.textContent,
                plan: card.dataset.plan,
                headline: card.querySelector(".trade-plan b")?.textContent,
              })),
              pickRows: document.querySelectorAll(".decide-row.is-pick").length,
            };
          });
          const context = [work, benchmark, budget, priority, width].join("/");
          assert.equal(result.budget, budget, context);
          assert.equal(result.overBudget, 0, context + ": plan over budget");
          assert.equal(result.invented, 0, context + ": invented usage");
          assert(result.pick, context + ": no pick");
          assert(!result.pick.seat, context + ": per-seat plan picked");
          assert(!result.outlierPicked, context + ": outlier picked");
          assert(result.pick.price <= budget, context);
          if (result.eligible)
            assert.equal(
              result.pick.work,
              result.bestWork,
              context + ": pick is not the most work above the floor",
            );
          assert.equal(result.labelPlan, result.pick.name, context);
          assert.match(result.label ?? "", /up to \$\d+ a month/, context);
          assert.deepEqual(
            result.trades.map((card) => card.title),
            [
              "If you want the most capable model",
              "If you want the most work done",
              "If you want another provider",
              "If you want to spend less",
            ],
            context + ": the four trade-off cards",
          );
          for (const card of result.trades)
            assert(
              card.plan !== result.pick.name &&
                card.headline !== result.pick.name,
              context + ": pick compared with itself",
            );
          assert.equal(result.pickRows, 1, context + ": pick marked once");
        }
      }
    }

    // The cards name their measure, compare work at the ranking's midpoint and
    // do not hide a rival run that a floor only just excludes.
    await page.locator("#decideWork").selectOption("tasks");
    await page.locator("#decideBenchmark").selectOption("overall");
    await page.locator('[data-budget="200"]').click();
    await page.locator('[data-priority="balanced"]').click();
    assert.match(
      await page.locator("#decideTradeNote").innerText(),
      /overall score out of 100.*FrontierCode, Terminal-Bench/,
    );
    const rival = page.locator('.trade[data-plan="ChatGPT Pro 200"]');
    assert.match(
      await rival.innerText(),
      /GPT-6\.3 Astra · High\s+[\d.]+ points lower overall[\s\S]*GPT-6\.3 Astra · Medium\s+[\d.]+ points lower overall\s+about the same work as Claude Ultra/,
    );
    const shown = await rival.locator(".trade-delta span").nth(1).innerText();
    const expected = await page.evaluate(() => {
      const { options, pick } = decideState();
      const mid = (o?: Option) =>
        o?.tasks ? Math.sqrt(o.tasks[0] * o.tasks[1]) : 0;
      const run = options.find(
        (o) =>
          o.plan.name === "ChatGPT Pro 200" &&
          o.model === "GPT-6.3 Astra" &&
          o.effort === "High",
      );
      return Math.round((100 * mid(run)) / mid(pick));
    });
    assert.equal(shown, "about " + expected + "% of the work of Claude Ultra");

    // A custom amount works like a preset and is restored from a shared link.
    await page.locator("#decideWork").selectOption("tasks");
    await page.locator("#decideBenchmark").selectOption("frontier");
    await page.locator('[data-priority="balanced"]').click();
    await page.locator("#decideBudget").fill("35");
    assert.equal(
      await page.locator('.budget-chips [aria-pressed="true"]').count(),
      0,
    );
    const shared = new URL(page.url());
    assert.equal(shared.searchParams.get("budget"), "35");
    await page.locator('[data-priority="capable"]').click();
    await page.locator("#decideSort").selectOption("fee");
    const link = page.url();
    const fees = await page
      .locator(".decide-row:not(.decide-row-head) .decide-fee")
      .evaluateAll((cells) =>
        cells.map((cell) =>
          Number((cell.textContent ?? "").replace(/[^0-9.]/g, "")),
        ),
      );
    assert(fees.length > 3);
    assert.deepEqual(
      fees,
      [...fees].sort((a, b) => a - b),
    );
    assert(fees.every((fee) => fee <= 35));
    await page.goto(link);
    assert.equal(await page.locator("#decideBudget").inputValue(), "35");
    assert.equal(
      await page
        .locator('[data-priority="capable"]')
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(await page.locator("#decideSort").inputValue(), "fee");

    // Rows disclose details in place and can feed the comparison.
    const row = page.locator(".decide-row-main").first();
    await row.click();
    assert.equal(
      await page
        .locator(".decide-row-main")
        .first()
        .getAttribute("aria-expanded"),
      "true",
    );
    assert(await page.locator(".decide-detail").isVisible());
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".decide-detail").count(), 0);

    // Every plan is compared at the same three capability levels: the run
    // covering the most work at or above each floor, or nothing below it.
    await page.locator('[data-budget="200"]').click();
    await page.locator("#decideBenchmark").selectOption("overall");
    for (const priority of ["balanced", "capable", "volume"]) {
      await page.locator(`[data-priority="${priority}"]`).click();
      if (
        (await page.locator("#decideMore").getAttribute("aria-expanded")) ===
        "false"
      )
        await page.locator("#decideMore").click();
      const levels = await page.evaluate(() => {
        const state = decideState();
        const problems: string[] = [];
        const rows = [
          ...document.querySelectorAll<HTMLElement>(
            ".decide-row:not(.decide-row-head)",
          ),
        ];
        for (const row of rows) {
          const name = row.dataset.plan ?? "";
          const options = state.options.filter((o) => o.plan.name === name);
          let previous = -1;
          for (const level of ["capable", "balanced", "volume"]) {
            const cell = row.querySelector<HTMLElement>(
              `[data-level="${level}"]`,
            );
            const floor = state.top * decidePriorities[level].floor - 1e-9;
            const reach = options.filter((o) => o.score >= floor);
            const priced = reach.filter((o) => o.tasks);
            const guarded = priced.filter((o) => !state.weak.has(o));
            const pool = guarded.length ? guarded : priced;
            const text = cell?.textContent ?? "";
            if (!reach.length) {
              if (!cell?.classList.contains("is-none"))
                problems.push(name + " " + level + ": invented a level");
              continue;
            }
            if (cell?.classList.contains("is-none"))
              problems.push(name + " " + level + ": missing level");
            if (!pool.length) {
              if (!/not published|No turn data yet/.test(text))
                problems.push(name + " " + level + ": invented usage");
              continue;
            }
            // Plans rank on the geometric midpoint of their work range.
            const mid = (o: (typeof pool)[number]) =>
              o.tasks ? Math.sqrt(o.tasks[0] * o.tasks[1]) : 0;
            const best = pool.sort((a, b) => mid(b) - mid(a))[0];
            const work = mid(best);
            if (!text.includes(best.model + " · " + best.effort))
              problems.push(name + " " + level + ": not the most work");
            // A lower bar can never cover less work.
            if (work < previous) problems.push(name + " " + level + ": order");
            previous = work;
          }
        }
        return {
          problems,
          rows: rows.length,
          active: [...document.querySelectorAll(".decide-level.is-active")].map(
            (cell) => cell.getAttribute("data-level"),
          ),
        };
      });
      assert.deepEqual(levels.problems, [], priority + " at " + width);
      assert(levels.rows > 12);
      assert(
        levels.active.filter(Boolean).every((level) => level === priority),
        "the chosen priority is the highlighted level",
      );
    }
    // A model capped at part of the allowance says so, and the open row lists
    // every model and level the plan offers.
    await page.locator('[data-priority="capable"]').click();
    const claude = page.locator('.decide-row[data-plan="Claude Ultra"]');
    await claude.locator(".decide-row-main").click();
    assert.match(
      await claude.locator(".decide-cap").innerText(),
      /Fable 5\.2 can use up to 50% of this plan’s weekly allowance/,
    );
    assert(
      (await claude.locator('.decide-run[role="row"]').count()) > 6,
      "every model and level on the plan is listed",
    );
    assert(
      (await claude.locator(".decide-run .tag-value").count()) >= 2,
      "the runs chosen for each level are marked",
    );
    await claude.locator(".decide-row-main").click();
    // Claude Max has the same models, so it leads with Opus 5.6 as well.
    const max = page.locator('.decide-row[data-plan="Claude Max"]');
    assert.match(
      await max.locator('[data-level="capable"]').innerText(),
      /≈ [\d,–]+ tasks\s+Opus 5\.6 · High/,
    );
    assert.equal(
      await max
        .locator('[data-level="capable"] .decide-level-model')
        .innerText(),
      await claude
        .locator('[data-level="capable"] .decide-level-model')
        .innerText(),
      "the same model and level on both Claude tiers",
    );
    await max.locator(".decide-row-main").click();
    // Opus 5.6 usage is measured on this plan, so the row is not provisional.
    assert.match(
      await max.locator(".decide-detail").innerText(),
      /Modeled from measured accounts/,
    );
    await max.locator(".decide-row-main").click();
    await page.locator("#decideMore").click();
    await page.locator('[data-priority="balanced"]').click();

    // The open-weight comparison only uses sourced licence flags.
    await page.locator('[data-budget="200"]').click();
    await page.locator('[data-priority="balanced"]').click();
    const open = await page.evaluate(() => ({
      hidden: (document.getElementById("decideOpen") as HTMLElement).hidden,
      bars: [...document.querySelectorAll(".open-bar")].map((bar) =>
        Number(
          (bar.querySelector(".open-track") as HTMLElement).style
            .getPropertyValue("--share")
            .trim(),
        ),
      ),
      text: document.getElementById("decideOpenVerdict")?.textContent ?? "",
      flagged: decideState().options.filter((o) => o.open !== null).length,
    }));
    assert(open.flagged > 0, "licence flags reach the page");
    assert.equal(open.hidden, false);
    assert(open.bars.length >= 3);
    assert(open.bars.every((share) => share > 0 && share <= 1));
    assert.equal(Math.max(...open.bars), 1);
    assert.match(open.text, /× (more|less) work than/);
    await page.locator("#decideKind").selectOption("open");
    assert.equal(
      await page.evaluate(
        () =>
          document.querySelectorAll(
            ".decide-row:not(.decide-row-head) .tag-open",
          ).length ===
          document.querySelectorAll(".decide-row:not(.decide-row-head)").length,
      ),
      true,
      "open-weight filter shows only flagged models",
    );
    await page.locator("#decideKind").selectOption("");

    // "Chart the top plans" carries the pick into the comparison.
    const pickName = await page.evaluate(
      () => decideState().pick?.plan.name ?? "",
    );
    await page.locator("[data-decide-compare]").click();
    await page.locator("#compare").waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => comparedPlans[0]), pickName);

    if (width === 1440) {
      // Styled option menu: pointer, keyboard, type-ahead and dismissal.
      const select = page.locator("#plotBenchmark");
      const menu = page.locator("#selectMenu");
      await select.click();
      assert(await menu.isVisible());
      assert.equal(await select.getAttribute("aria-expanded"), "true");
      assert.equal(
        await menu.locator('[role="option"]').count(),
        await select.locator("option:not([hidden])").count(),
      );
      // Benchmarks with nothing to plot for these plans are not offered.
      assert.doesNotMatch(await menu.innerText(), /no (cost )?data for/);
      assert.doesNotMatch(await menu.innerText(), /\b0\/\d+ |\b0 points/);
      assert.equal(
        await menu.locator('[aria-selected="true"]').count(),
        1,
        "the current value is marked",
      );
      await page.keyboard.press("Escape");
      assert(await menu.isHidden());
      assert.equal(await select.getAttribute("aria-expanded"), "false");
      await select.focus();
      await page.keyboard.press("ArrowDown");
      assert(await menu.isVisible(), "arrow key opens the menu");
      await page.keyboard.press("Home");
      await page.keyboard.press("Enter");
      assert(await menu.isHidden());
      assert.equal(
        await select.inputValue(),
        await select
          .locator("option:not([hidden])")
          .first()
          .getAttribute("value"),
      );
      assert.equal(
        new URL(page.url()).searchParams.get("benchmark") ??
          new URLSearchParams(new URL(page.url()).hash).get("benchmark"),
        await select.inputValue(),
        "choosing an option fires the same change as the native control",
      );
      await select.click();
      await page.keyboard.type("term");
      await page.keyboard.press("Enter");
      assert.equal(await select.inputValue(), "terminal");
      await select.click();
      await page.mouse.click(4, 500);
      assert(await menu.isHidden(), "outside click dismisses the menu");
      // Inside a modal dialog the menu must render above the dialog.
      await page.locator("#chooseFeatured").click();
      await page.locator("#compareSort").click();
      assert(await menu.isVisible());
      assert.equal(
        await page.evaluate(() =>
          Boolean(
            document.getElementById("selectMenu")?.closest("dialog[open]"),
          ),
        ),
        true,
      );
      await menu.locator('[role="option"]').nth(1).click();
      assert.equal(await page.locator("#compareSort").inputValue(), "low");
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Budget picks follow the disclosed rule in both work units, on five capability measures, four budgets and three priorities; shared state, the scaled Claude Max estimate, open-weight comparison and option menus verified.",
  );
} finally {
  await browser.close();
}
