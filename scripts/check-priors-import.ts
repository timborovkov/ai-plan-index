import assert from "node:assert/strict";
import {
  importSnapshot,
  type ExistingBenchmarks,
  type PriorsObservation,
} from "./import-priors.ts";
const mapping = [{ id: "model-v1", sourceName: "Model V1", model: "Model V1" }];
const benchmark = "aa-frontiercode-2-0";
const obs = (
  value = 20,
  costUsd: number | null = 2,
  extra: Partial<PriorsObservation> = {},
) => ({
  variantId: "model-v1@high",
  benchmarkId: benchmark,
  value,
  costUsd,
  sourceUrl: "https://example.com/run",
  ...extra,
});
const snapshot = (observations: PriorsObservation[]) => ({
  models: [{ id: "model-v1", name: "Model V1" }],
  variants: [
    { id: "model-v1@high", modelId: "model-v1", effort: "high" },
    { id: "model-v1@max~fallback", modelId: "model-v1", effort: "max" },
  ],
  observations,
});
const empty: ExistingBenchmarks = { coding: [], terminal: [], leaderboard: [] };
const run = (observations: PriorsObservation[], existing = empty) =>
  importSnapshot(snapshot(observations), mapping, existing);
const imported = run([obs(0, null)]);
assert.equal(imported.coding[0].pass, 0, "zero is a valid score");
assert.equal(imported.coding[0].fcTask, null, "missing cost stays missing");
assert.equal(
  run([obs(0, null)], { ...empty, coding: imported.coding }).additions.length,
  0,
  "idempotent",
);
assert.equal(
  run([obs(0, 4)], { ...empty, coding: imported.coding }).additions.length,
  0,
  "never splice a new cost into an old score",
);
assert.equal(
  run([obs(), obs(30)]).additions.length,
  0,
  "conflicting observations cannot win by input order",
);
assert.equal(
  run([obs(), obs()]).additions.length,
  1,
  "identical duplicate observations coalesce",
);
for (const observation of [
  obs(101),
  obs(10, -1),
  obs(10, 1, { sourceUrl: "http://example.com/run" }),
])
  assert.equal(
    run([observation]).additions.length,
    0,
    "reject invalid measurements and sources",
  );
assert.equal(
  run([obs(20, 2, { variantId: "model-v1@max~fallback" })]).additions.length,
  0,
  "configured variants remain separate",
);
assert.equal(
  run([obs(20, 2, { benchmarkId: "aa-frontiercode-1-1" })]).additions.length,
  0,
  "do not mix benchmark versions",
);
const terminal = obs(20, 2, {
  benchmarkId: "aa-terminalbench-v4-1",
  harness: "mini-SWE-agent",
});
assert.equal(
  run([terminal], {
    ...empty,
    leaderboard: [{ model: "Model V1", effort: "High" }],
  }).additions.length,
  0,
  "preserve leaderboard fallback",
);
assert.equal(
  run([{ ...terminal, harness: null }]).additions.length,
  0,
  "Terminal requires a harness",
);
assert.throws(
  () =>
    importSnapshot(
      snapshot([]),
      [{ ...mapping[0], sourceName: "Model V2" }],
      empty,
    ),
  /identity/,
);
console.log("Priors import safety and idempotence checks passed.");
const telemetry = obs(1.25, 1.25, {
  benchmarkId: "t3-cost-per-turn",
  sourceUrl: "https://t3.codes",
  details: { users: 12, turns: 200, window: "2026-11-26 to 2026-12-03" },
});
const t3 = run([telemetry], { ...empty, coding: imported.coding });
assert.equal(t3.coding[0].turnCost, 1.25);
assert.equal(t3.coding[0].pass, 0, "T3 import preserves benchmark result");
assert.equal(t3.coding[0].fcTask, null, "T3 is not a benchmark task cost");
assert.equal(t3.coding[0].turnSample?.turns, 200);
assert.equal(
  run([telemetry], { ...empty, coding: t3.coding }).additions.length,
  0,
);
assert.equal(
  run([{ ...telemetry, value: 2 }]).additions.length,
  0,
  "reject inconsistent costs",
);
assert.equal(
  run([{ ...telemetry, details: undefined }]).additions.length,
  0,
  "retain sample provenance",
);
assert.equal(
  run([
    telemetry,
    { ...telemetry, details: { ...telemetry.details, turns: 300 } },
  ]).additions.length,
  0,
  "reject conflicting samples",
);
assert.equal(
  run([{ ...telemetry, value: 125, costUsd: 125 }]).coding[0].turnCost,
  125,
  "USD telemetry is not a percent score",
);
