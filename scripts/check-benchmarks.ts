import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { loadIndex } from "./data.ts";

// Recompute the Economic work blend from the feed, independently of the page.
const data = await loadIndex();
const blend = data.benchmarkBlends.find((b) => b.id === "work");
assert(blend, "Economic work blend exists");
const key = (model: string) =>
  model
    .toLowerCase()
    .replace(/^claude /, "")
    .replace(/[^a-z0-9]/g, "");
const positions = new Map<string, { model: string; parts: number[] }>();
for (const id of blend.components) {
  const best = new Map<string, { model: string; score: number }>();
  for (const r of data.benchmarkFeed.results) {
    if (r.benchmark !== id) continue;
    const current = best.get(key(r.model));
    if (!current || r.score > current.score) best.set(key(r.model), r);
  }
  const values = [...best.values()].map((r) => r.score);
  assert(values.length >= 2, id + " has at least two models");
  for (const [k, r] of best) {
    const below = values.filter((v) => v < r.score).length;
    const ties = values.filter((v) => v === r.score).length - 1;
    const entry = positions.get(k) ?? { model: r.model, parts: [] };
    entry.parts.push((100 * (below + ties / 2)) / (values.length - 1));
    positions.set(k, entry);
  }
}
const expected = [...positions.values()]
  .filter((e) => e.parts.length >= blend.minimum)
  .map((e) => ({
    model: e.model,
    score: e.parts.reduce((a, b) => a + b, 0) / e.parts.length,
    coverage: e.parts.length,
  }))
  .sort((a, b) => b.score - a.score || a.model.localeCompare(b.model));

const gdpPdf = data.benchmarkFeed.results
  .filter((r) => r.benchmark === "aa-gdp-pdf")
  .map((r) => ({ model: r.model, effort: r.effort, score: r.score }));

const html = await readFile(
  new URL("../outputs/AI subscription value.html", import.meta.url),
  "utf8",
);
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" },
);
const rows = () =>
  Array.from(
    document.querySelectorAll<HTMLTableRowElement>("#boardBody tr"),
    (row) => ({
      rank: Number(row.cells[0]?.textContent),
      model: row.querySelector(".record-primary")?.textContent ?? "",
      score: Number(
        (row.cells[2]?.querySelector("a, b")?.textContent ?? "").replace(
          /[,%]/g,
          "",
        ),
      ),
      detail: row.cells[3]?.textContent ?? "",
    }),
  );
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(10000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://board.invalid/**", (route) =>
      route.fulfill({ contentType: "text/html", body: html }),
    );
    // The offline file opens on Compare; switch to the Models view in place.
    await page.goto("http://board.invalid/");
    await page.evaluate(() => showGuideRoute("boardPanel"));
    assert.equal(await page.locator("#boardPick").inputValue(), "blend:work");
    const work = await page.evaluate(rows);
    assert.equal(work.length, expected.length, "every qualifying model ranked");
    work.forEach((row, i) => {
      // Tied blend scores share a rank.
      assert.equal(
        row.rank,
        expected.findIndex((e) => e.score === expected[i].score) + 1,
      );
      assert.equal(row.model, expected[i].model);
      assert.equal(row.score, Number(expected[i].score.toFixed(1)));
      assert.match(
        row.detail,
        new RegExp(expected[i].coverage + " of " + blend.components.length),
      );
    });

    // A single benchmark keeps its published unit and sorts best first.
    await page.selectOption("#boardPick", "aa-gdpval-aa");
    const gdpval = await page.evaluate(rows);
    assert(gdpval.length >= 20, "GDPval-AA lists the indexed models");
    assert(gdpval.every((r, i) => i === 0 || gdpval[i - 1].score >= r.score));
    assert(gdpval[0].score > 1000, "GDPval-AA stays an Elo rating");
    const perModel = gdpval.length;

    // Tied results share a rank and the next rank skips (1, 2, 2, 4).
    await page.selectOption("#boardPick", "gdpx-cybersecurity");
    const tied = await page.evaluate(rows);
    assert(
      tied.some((r, i) => i > 0 && r.score === tied[i - 1].score),
      "GDPx: Cybersecurity has tied results",
    );
    for (const r of tied)
      assert.equal(r.rank, tied.findIndex((t) => t.score === r.score) + 1);
    await page.selectOption("#boardPick", "aa-gdpval-aa");
    await page.check("#boardLevels");
    assert((await page.evaluate(rows)).length > perModel, "every level shown");

    // A custom blend survives a shared link.
    await page.selectOption("#boardPick", "custom");
    assert.equal(await page.locator("#boardBuilder").isVisible(), true);
    for (const id of ["aa-gdpval-aa", "gdpx", "epoch-eci", "frontier"])
      await page.check('#boardSet input[value="' + id + '"]');
    const custom = await page.evaluate(rows);
    assert(custom.length > 10, "custom blend ranks models");
    const params = await page.evaluate(() =>
      [...new URL(routeURL("boardPanel", serializeGuide!()).href).searchParams]
        .map(([k, v]) => k + "=" + encodeURIComponent(v))
        .join("&"),
    );
    assert.match(params, /board=custom/);
    assert.deepEqual(
      new URLSearchParams(params).get("blend")?.split(",").sort(),
      ["aa-gdpval-aa", "epoch-eci", "frontier", "gdpx"],
    );
    await page.goto("http://board.invalid/?" + params);
    await page.evaluate(() => showGuideRoute("boardPanel"));
    assert.equal(await page.locator("#boardPick").inputValue(), "custom");
    assert.deepEqual(await page.evaluate(rows), custom);

    // The Models overview puts each GDP.pdf result under its own header.
    await page.evaluate(() => showGuideRoute("overviewPanel"));
    const misplaced = await page.evaluate((results) => {
      const table = document
        .querySelector("#overviewBody")
        ?.closest("table") as HTMLTableElement;
      const headers = Array.from(table.tHead?.rows[0].cells ?? [], (c) =>
        c.textContent?.trim(),
      );
      const column = headers.indexOf("GDP.pdf v1.1");
      return results.filter((r) => {
        const row = Array.from(table.tBodies[0].rows).find(
          (tr) =>
            tr.cells[0].textContent?.trim().startsWith(r.model) &&
            tr.cells[1].textContent?.trim() === r.effort,
        );
        return (
          row &&
          row.cells[column]?.textContent?.trim() !== r.score.toFixed(1) + "%"
        );
      });
    }, gdpPdf);
    assert.deepEqual(misplaced, [], "GDP.pdf overview cells match the feed");

    // GDP.pdf in Compare must stand on measured costs, like FrontierCode.
    await page.evaluate(() => showGuideRoute("compare"));
    await page.check("#showLevels");
    await page.selectOption("#plotBenchmark", "gdpPdf");
    for (const axis of ["attemptCost", "subscriptionCost"]) {
      await page.selectOption("#plotValue", axis);
      const gdp = await page.evaluate(() =>
        plottedScorePoints.map((p) => plotScore(p, "gdpPdf").cost),
      );
      // Flagship model lines only: smaller and older lines stay off the chart.
      assert(gdp.length >= 30, "GDP.pdf plots most default runs on " + axis);
      assert(gdp.every((cost) => typeof cost === "number" && cost > 0));
    }
    // The leaderboard's cheapest-plan cost uses Compare's calculation: never
    // dearer than any plotted plan, and identical when it names that plan.
    const agreement = await page.evaluate(() => {
      boardAllowances = null;
      return plottedScorePoints.map((p) => {
        const best = boardSubscriptionCost({
          model: p.model,
          effort: p.effort,
          score: p.score,
          cost: plotScore(p, "gdpPdf").cost ?? null,
          source: "",
        });
        return {
          found: !!best,
          cheaper: !!best && best.range[1] <= p.high * (1 + 1e-9),
          same:
            best?.plan.name !== p.plan.name ||
            (Math.abs(best.range[0] - p.low) < 1e-12 &&
              Math.abs(best.range[1] - p.high) < 1e-12),
        };
      });
    });
    assert(agreement.length >= 30);
    const bad = agreement.filter((a) => !(a.found && a.cheaper && a.same));
    assert.deepEqual(bad, []);

    if (width === 390)
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
        "no horizontal overflow on mobile",
      );
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(
  "Benchmark leaderboards, the Economic work blend, custom blends, shared links and GDP.pdf costs in Compare verified.",
);
