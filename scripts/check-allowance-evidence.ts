import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { auditAllowance, applyAllowanceReview } from "./allowance-audit.ts";
import { loadIndex } from "./data.ts";
const asOf = "2026-12-06",
  row = { id: "test", plan: "Plan", sampleEffort: "High", low: 100, high: 100 };
const review = {
  status: "documented" as const,
  reviewedOn: asOf,
  sampledOn: "2026-12-01",
  samplePlan: "Plan",
  tokenMix: "Recorded mix",
  uncertaintyFraction: 0.05,
  issues: [],
};
assert(auditAllowance(row, review, asOf).eligible);
assert.deepEqual(
  [
    applyAllowanceReview(row, review, asOf).low,
    applyAllowanceReview(row, review, asOf).high,
  ],
  [95, 105],
);
assert.equal(row.low, 100, "source ledger is immutable");
assert(!auditAllowance(row, null, asOf).eligible);
assert(
  !auditAllowance(row, { ...review, sampledOn: "2026-09-01" }, asOf).eligible,
);
assert(
  !auditAllowance(row, { ...review, reviewedOn: "2026-10-01" }, asOf).eligible,
);
assert(
  !auditAllowance(row, { ...review, samplePlan: "Other tier" }, asOf).eligible,
);
assert(!auditAllowance(row, { ...review, samplePlan: null }, asOf).eligible);
assert(
  !auditAllowance(
    row,
    { ...review, sampledOn: null, sourceDataOn: "2026-12-01" },
    asOf,
  ).eligible,
  "a source date is not a sample date",
);
assert(
  !auditAllowance(row, { ...review, uncertaintyFraction: null }, asOf).eligible,
  "no false precision",
);
assert(
  !auditAllowance({ ...row, taskCostComparable: false }, review, asOf).eligible,
);
const data = await loadIndex();
const fable = data.subscriptionProjections.find((r) => r.model === "Fable 5.2");
assert(fable);
assert.equal(fable.apiValueRatio, 13.6);
assert.equal(fable.low, 2720);
assert.equal(fable.reading, "own");
assert(!fable.evidence.eligible);
// Claude Max has no Fable measurement: it is Ultra's reading at half the fee,
// flagged as an estimate, and never replaces the measured row.
const fableMax = data.subscriptionProjections.find(
  (r) => r.model === "Fable 5.2" && r.plan === "Claude Max",
);
assert(fableMax);
assert.equal(fable.plan, "Claude Ultra");
assert(!fable.provisional);
assert(fableMax.provisional);
assert.equal(fableMax.low, fable.low / 2);
assert.match(fableMax.basis, /Not measured on Claude Max/);
assert.equal(
  fableMax.mixedUsage?.components[0].weeklyApiValue,
  (fable.mixedUsage?.components[0].weeklyApiValue ?? 0) / 2,
);
const source: {
  observations: {
    variantId: string;
    details: { readings: { id: string; ratio: number }[] };
  }[];
} = JSON.parse(
  await readFile(
    new URL(
      "../data/imports/allowance-audit-source-2026-12-06.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const own = source.observations
  .find((r) => r.variantId === "claude-fable-5.2@max")
  ?.details.readings.find((r) => r.id === "own");
assert(own);
assert.equal(
  Number((1 / own.ratio).toFixed(1)),
  fable.apiValueRatio,
  "use Fable-only reading, not shared-pool ratio",
);
const sol = data.capacity.find((r) => r.id === "sol");
assert(sol);
assert.equal(
  sol.category,
  "modeled",
  "tier transfer is not a direct observation",
);
assert.deepEqual(sol.nominalAllowance, [3880, 3880]);
assert.deepEqual([sol.low, sol.high], [3686, 4074]);
console.log(
  "Allowance provenance, range propagation, stale samples and Fable-only allocation verified.",
);

type TokenCount = { input: number; output: number; cacheRead: number };
const neonAudit: {
  sources: {
    id: string;
    recordedApiWorth: number;
    weeklyQuotaPoints: number;
    weeksPerMonth: number;
    source: string;
    sample: {
      tokens?: TokenCount;
      segments?: { weekCumulative39: TokenCount };
    };
  }[];
} = JSON.parse(
  await readFile(
    new URL(
      "../data/imports/neon-allowance-audit-2026-12-06.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
for (const record of neonAudit.sources) {
  const row = data.capacity.find((r) => r.id === record.id);
  assert(row);
  const expected =
    (record.recordedApiWorth / (record.weeklyQuotaPoints / 100)) *
    record.weeksPerMonth;
  assert.equal(row.low, expected);
  assert.equal(row.high, expected);
  assert.equal(
    row.sampleEffort,
    null,
    "mixed sample must not masquerade as an Xhigh measurement",
  );
  assert.deepEqual(row.sampleEfforts, ["High", "Xhigh"]);
  assert.equal(row.source, record.source);
  assert(
    !row.evidence.eligible,
    "larger sample still has unquantified workload/account uncertainty",
  );
  const tokens =
    record.id === "p60"
      ? record.sample.tokens
      : record.id === "p63"
        ? record.sample.segments?.weekCumulative39
        : null;
  if (tokens)
    assert(
      Math.abs(
        (tokens.input * 3 + tokens.output * 15 + tokens.cacheRead * 0.15) /
          1e6 -
          record.recordedApiWorth,
      ) < 1e-6,
      "reprice recorded token counts, not normalized totals",
    );
}
const ultra = data.capacity.find((r) => r.id === "p63");
assert(ultra?.low != null);
assert(Math.abs(ultra.low - 7006.898215384615) < 1e-8);
assert(
  Math.abs(14155 * 0.2955 - 4183) < 1,
  "reproduce the rejected 97%-mix conversion",
);
assert(
  Math.abs(14155 * 0.495 - ultra.low) < 1,
  "90%-mix conversion agrees with original API worth within stored-token rounding",
);
assert.equal(
  data.capacity.find((r) => r.id === "neon-medium-tokenusage-ultra20")
    ?.alternativeTo,
  "p63",
);
assert.equal(
  data.capacity.find((r) => r.id === "neon-medium-tokenusage-ultra20")?.low,
  10000,
  "retain conflicting source instead of rewriting it",
);
assert.equal(data.capacity.find((r) => r.id === "p72")?.alternativeTo, "p58");
assert.equal(data.capacity.find((r) => r.id === "p73")?.alternativeTo, "p74");
assert.equal(
  data.capacity.find((r) => r.id === "p75")?.alternativeTo,
  "claude-ultra-opus-2x-max",
);
assert.equal(data.capacity.find((r) => r.id === "p72")?.low, 990);
assert.equal(data.capacity.find((r) => r.id === "p73")?.low, 4900);
assert.equal(data.capacity.find((r) => r.id === "p75")?.low, 9900);
console.log(
  "Neon original-token arithmetic, mixed effort provenance and alternative estimates verified.",
);
