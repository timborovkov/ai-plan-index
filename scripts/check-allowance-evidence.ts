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
assert.equal(fable.apiValueRatio, 12);
assert.equal(fable.low, 2400);
assert.equal(fable.reading, "own");
assert(!fable.evidence.eligible);
// Claude Max now has its own published Fable reading. Both plans carry the
// same per-token price in the source, so Max is exactly half of Ultra.
const fableMax = data.subscriptionProjections.find(
  (r) => r.model === "Fable 5.2" && r.plan === "Claude Max",
);
assert(fableMax);
assert.equal(fable.plan, "Claude Ultra");
assert(!fable.provisional);
assert(!fableMax.provisional);
assert.equal(fableMax.low, fable.low / 2);
assert.equal(
  fableMax.mixedUsage?.components[0].weeklyApiValue,
  (fable.mixedUsage?.components[0].weeklyApiValue ?? 0) / 2,
);
// Each plan's Fable half is its own ratio × fee over four weeks.
for (const row of [fable, fableMax]) {
  const mix = row.mixedUsage;
  assert(mix);
  assert.equal(
    mix.components[0].weeklyApiValue * mix.weeksPerMonth,
    row.apiValueRatio * row.price,
  );
}
const refresh: {
  changes: { model: string; plan: string; after: number }[];
} = JSON.parse(
  await readFile(
    new URL(
      "../data/imports/priors-2026-12-20-subscription-refresh.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
assert.equal(
  refresh.changes.find(
    (r) => r.model === "Fable 5.2" && r.plan === "Claude Ultra",
  )?.after,
  fable.apiValueRatio,
  "use the recorded Fable-only reading, not the shared-pool ratio",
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
// Ultra 5× and 20× were remeasured after Google changed the quota pool.
const neonRefresh: {
  sources: {
    id: string;
    source: string;
    weeksPerMonth: number;
    segments: { weeklyQuotaPoints: number; recordedApiWorth: number }[];
  }[];
} = JSON.parse(
  await readFile(
    new URL(
      "../data/imports/neon-allowance-refresh-2026-12-22.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const refreshed = new Set(neonRefresh.sources.map((r) => r.id));
assert.deepEqual([...refreshed], ["p62", "p63"]);
for (const record of neonRefresh.sources) {
  const row = data.capacity.find((r) => r.id === record.id);
  assert(row?.low != null);
  const total = (key: "weeklyQuotaPoints" | "recordedApiWorth") =>
    record.segments.reduce((sum, segment) => sum + segment[key], 0);
  const expected =
    (total("recordedApiWorth") / (total("weeklyQuotaPoints") / 100)) *
    record.weeksPerMonth;
  assert(Math.abs(row.low - expected) < 1e-8);
  assert.equal(row.high, row.low);
  assert.equal(row.source, record.source);
  assert.equal(row.sampleEffort, null);
  assert.deepEqual(row.sampleEfforts, ["High", "Xhigh"]);
  assert(!row.evidence.eligible);
}
for (const record of neonAudit.sources) {
  if (refreshed.has(record.id)) continue;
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
// The archived November sample still documents the rejected conversion.
const novemberUltra = neonAudit.sources.find((r) => r.id === "p63");
assert(novemberUltra);
const novemberValue =
  (novemberUltra.recordedApiWorth / (novemberUltra.weeklyQuotaPoints / 100)) *
  novemberUltra.weeksPerMonth;
assert(Math.abs(novemberValue - 7006.898215384615) < 1e-8);
assert(
  Math.abs(14155 * 0.2955 - 4183) < 1,
  "reproduce the rejected 97%-mix conversion",
);
assert(
  Math.abs(14155 * 0.495 - novemberValue) < 1,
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
