import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { beforeAll, test } from "bun:test";

async function runScript(name: string) {
  const path = fileURLToPath(new URL(name, import.meta.url));
  const child = Bun.spawn([process.execPath, path], {
    stdout: "inherit",
    stderr: "inherit",
  });
  assert.equal(await child.exited, 0, `${name} failed`);
}

beforeAll(() => runScript("build.ts"));
test("allowance evidence", () => runScript("check-allowance-evidence.ts"));
test("all allowance sources", () =>
  runScript("check-allowance-source-audit.ts"));
test("Priors import fixtures", () => runScript("check-priors-import.ts"));
test(
  "all available calculations",
  () => runScript("check-calculations.ts"),
  120_000,
);
test(
  "static site and offline index",
  () => runScript("check-site.ts"),
  360_000,
);
test("comparison explorer", () => runScript("check-explorer.ts"), 120_000);
test("search and provider marks", () => runScript("check-search.ts"), 120_000);
test("score highlights", () => runScript("check-highlights.ts"), 120_000);
test("value picks", () => runScript("check-value-picks.ts"), 120_000);
test("benchmark coverage", () => runScript("check-coverage.ts"), 120_000);
test("monthly API value", () => runScript("check-monthly-value.ts"), 120_000);
test(
  "Google model coverage",
  () => runScript("check-google-coverage.ts"),
  120_000,
);
test("chart evidence", () => runScript("check-chart-evidence.ts"), 120_000);

test("T3 subscription cost", () => runScript("check-turn-cost.ts"), 120_000);
