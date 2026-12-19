import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { beforeAll, test } from "bun:test";
import routes from "../src/routes.json" with { type: "json" };

async function runScript(name: string) {
  const path = fileURLToPath(new URL(name, import.meta.url));
  const child = Bun.spawn([process.execPath, path], {
    stdout: "inherit",
    stderr: "inherit",
  });
  assert.equal(await child.exited, 0, `${name} failed`);
}

beforeAll(() => runScript("build.ts"));
test("static host routing files", async () => {
  const redirects = await readFile(
    new URL("../dist/_redirects", import.meta.url),
    "utf8",
  );
  assert.match(redirects, /^\/budget\s+\/plans\/\?view=workloads\s+308!$/m);
  assert.match(redirects, /^\/budget\/\s+\/plans\/\?view=workloads\s+308!$/m);
  for (const section of Object.keys(routes))
    assert.match(
      redirects,
      new RegExp(`^/${section}\\s+/${section}/\\s+308$`, "m"),
    );
  for (const section of Object.keys(routes)) {
    await readFile(
      new URL("../dist/" + section + "/index.html", import.meta.url),
      "utf8",
    );
  }
  const vercel = JSON.parse(
    await readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  );
  assert.equal(vercel.trailingSlash, true);
  assert(
    vercel.redirects.some(
      (rule: { source: string; destination: string; permanent: boolean }) =>
        rule.source === "/budget" &&
        rule.destination === "/plans/?view=workloads" &&
        rule.permanent === true,
    ),
  );
});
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
test(
  "budget answer and option menus",
  () => runScript("check-decide.ts"),
  240_000,
);
test("comparison explorer", () => runScript("check-explorer.ts"), 120_000);
test("search and provider marks", () => runScript("check-search.ts"), 120_000);
test("score highlights", () => runScript("check-highlights.ts"), 120_000);
test("value picks", () => runScript("check-value-picks.ts"), 120_000);
test(
  "benchmark leaderboards and blends",
  () => runScript("check-benchmarks.ts"),
  120_000,
);
test("benchmark coverage", () => runScript("check-coverage.ts"), 120_000);
test("monthly API value", () => runScript("check-monthly-value.ts"), 120_000);
test(
  "Google model coverage",
  () => runScript("check-google-coverage.ts"),
  120_000,
);
test("chart evidence", () => runScript("check-chart-evidence.ts"), 120_000);

test("T3 subscription cost", () => runScript("check-turn-cost.ts"), 120_000);
