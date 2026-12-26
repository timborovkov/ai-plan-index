import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { allowanceActiveOn, applyAllowanceReview } from "./allowance-audit.ts";
import { loadIndex } from "./data.ts";
import type { AllowanceRecord, SourceIndex } from "./data-types.ts";

type Calculation = { tolerance?: number } & (
  | { kind: "published"; value: number }
  | { kind: "scaled"; base: number; factor: number }
  | { kind: "scaled-range"; base: [number, number]; factor: number }
  | {
      kind: "weighted-quota";
      apiWorth: number[];
      weeklyPoints: number[];
      weeksPerMonth: number;
    }
  | {
      kind: "token-quota";
      tokens: number[];
      apiRates: number[];
      weeklyFraction: number;
      weeksPerMonth: number;
    }
  | {
      kind: "credit-pool";
      mix: number[];
      credits: number;
      periodsPerMonth: number;
      tokensPerCreditUnit: number;
      apiRates: number[];
      debit: number[];
      offPeakFactor: number;
    }
  | {
      kind: "token-caps";
      inputCap: number;
      outputCap: number;
      mix: number[];
      debitFactor: number;
      priceFactors: [number, number];
      apiRates: number[];
    }
);
interface AuditReport {
  rows: {
    id: string;
    finding: string;
    status: string;
    sources: string[];
    after: { low: number | null; high: number | null };
    calculation?: Calculation;
    changedFields: string[];
  }[];
  projections: { model: string }[];
}
interface SampleRecords {
  "local-samples-round1-2026-11-09.json": {
    samples: {
      id: string;
      tokens: {
        cacheWriteTtl: string;
        cacheRead: number;
        input: number;
        output: number;
        cacheWrite: number;
        actual1hWritePerMtok: number;
      };
      pricesPerMtok: { cacheRead: number; input: number; output: number };
      percentagePointMerge: {
        existing: { worthUsd: number; weeklyPp: number }[];
      };
      window: { weekShare: number };
    }[];
  };
  "claude-max5x-opus55-round1-2026-10-03.json": {
    items: {
      observed: {
        session: {
          claudeOpus55: {
            inputTokens: number;
            outputTokens: number;
            cacheReadTokens: number;
            cacheWriteTokens: number;
          };
        };
        limits: { currentWeekAllModels: string };
      };
    }[];
  };
  "community-issues-round1-2026-09-29.json": {
    entries: {
      id: string;
      tokensM: { input: number; cacheRead: number; output: number };
      weeklyPctDelta: number;
    }[];
  };
  "gemini-weekly-round7-2026-09-21.json": {
    items: {
      id: string;
      observed: {
        pricesUsed: { input: number; cache: number; output: number };
        bTotal: {
          uncachedIn: number;
          cachedIn: number;
          out: number;
          deltaPct: number;
        };
      };
    }[];
  };
}

const read = async <T>(name: string): Promise<T> =>
  JSON.parse(
    await readFile(
      new URL("../data/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );
const [ledger, audit, archive, projections] = await Promise.all([
  read<AllowanceRecord[]>("allowances"),
  read<AuditReport>("imports/all-allowance-audit-2026-12-06"),
  read<{ sources: { url: string; record: unknown }[] }>(
    "imports/allowance-sample-records-2026-12-06",
  ),
  read<SourceIndex["subscriptionEstimates"]>("subscription-estimates"),
]);
const rows = new Map(ledger.map((r) => [r.id, r]));
assert.equal(audit.rows.length, rows.size);
assert.deepEqual(
  audit.rows.map((r) => r.id).sort(),
  [...rows.keys()].sort(),
  "every allowance needs an individual audit",
);
assert.deepEqual(
  audit.projections.map((r) => r.model).sort(),
  projections.map((r) => r.model).sort(),
);
// A second reading sets one end of a projection's range, so each one must match
// the archived import for the same plan, not merely look valid.
const secondReadings = await read<{
  page: string;
  plans: Record<
    string,
    { monthlyValue: number; basis: string; confirmed: string | null }
  >;
}>("imports/devforth-plan-limits-2026-12-07");
let reconciled = 0;
for (const estimate of projections)
  for (const entry of estimate.plans) {
    const cross = entry.crossCheck;
    if (!cross) continue;
    assert.notEqual(
      estimate.model,
      "GPT-6.3 Astra",
      "a 7 December reading cannot describe a model released on 11 December",
    );
    const archived = secondReadings.plans[entry.plan];
    const label = entry.plan + "/" + estimate.model + " cross-check";
    assert(archived, label + ": no archived reading for this plan");
    assert.equal(cross.source, secondReadings.page, label + ": source");
    assert.equal(cross.monthlyValue, archived.monthlyValue, label + ": value");
    assert.equal(cross.basis, archived.basis, label + ": basis");
    assert.equal(cross.confirmed, archived.confirmed, label + ": date");
    reconciled++;
  }
assert(reconciled > 0, "second readings are reconciled against their import");
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0),
  dot = (a: number[], b: number[]) => sum(a.map((v, i) => v * b[i]));
const close = (
  actual: number,
  expected: number,
  tolerance: number,
  label: string,
) =>
  assert(
    Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual} vs ${expected}`,
  );
let calculations = 0;
for (const entry of audit.rows) {
  const row = rows.get(entry.id),
    c = entry.calculation;
  assert(row);
  assert(
    entry.finding && entry.status && entry.sources.length,
    entry.id + ": missing audit evidence",
  );
  for (const source of entry.sources)
    assert(new URL(source).protocol === "https:");
  assert.equal(row.low, entry.after.low, entry.id + ": audit is stale");
  assert.equal(row.high, entry.after.high, entry.id + ": audit is stale");
  if (!c) continue;
  let low: number, high: number;
  switch (c.kind) {
    case "published":
      low = high = c.value;
      break;
    case "scaled":
      low = high = c.base * c.factor;
      break;
    case "scaled-range":
      [low, high] = c.base.map((n) => n * c.factor);
      break;
    case "weighted-quota":
      low = high =
        (sum(c.apiWorth) / sum(c.weeklyPoints)) * 100 * c.weeksPerMonth;
      break;
    case "token-quota":
      low = high =
        (dot(c.tokens, c.apiRates) / 1e6 / c.weeklyFraction) * c.weeksPerMonth;
      break;
    case "credit-pool":
      close(sum(c.mix), 1, 1e-12, entry.id + " token mix");
      low =
        (((c.credits * c.periodsPerMonth * c.tokensPerCreditUnit) / 1e6) *
          dot(c.mix, c.apiRates)) /
        dot(c.mix, c.debit);
      high = low / c.offPeakFactor;
      break;
    case "token-caps": {
      const tokens =
        Math.min(c.inputCap / (c.mix[0] + c.mix[1]), c.outputCap / c.mix[2]) /
        c.debitFactor;
      [low, high] = c.priceFactors.map(
        (f) => (tokens / 1e6) * dot(c.mix, c.apiRates) * f,
      );
      break;
    }
    default:
      assert.fail("Unknown allowance calculation");
  }
  // Preserve the precision in pre-existing source values; corrected calculations retain full precision.
  const tolerance =
    c.tolerance ??
    (entry.changedFields.includes("low")
      ? 1e-8
      : c.kind === "published"
        ? 0
        : Number.isInteger(row.low) && Number.isInteger(row.high)
          ? 1
          : 0.011);
  assert(row.low != null && row.high != null);
  close(row.low, low, tolerance, entry.id + " low");
  close(row.high, high, tolerance, entry.id + " high");
  calculations++;
}

// Replay the corrected values from the archived upstream token records, independently
// of the convenient arithmetic constants in our audit manifest.
function source<Key extends keyof SampleRecords>(
  name: Key,
): SampleRecords[Key] {
  const item = archive.sources.find((s) => s.url.endsWith("/" + name));
  assert(item, `Missing archived sample ${name}`);
  return item.record as SampleRecords[Key];
}
function ledgerRow(id: string) {
  const row = rows.get(id);
  assert(row, `Missing allowance ${id}`);
  return row;
}
function low(id: string) {
  const value = ledgerRow(id).low;
  assert(value != null, `Unquantified allowance ${id}`);
  return value;
}
const local = source("local-samples-round1-2026-11-09.json");
const opus = local.samples.find(
  (s) => s.id === "claude-pro-opus55-5h-2026-11-07",
);
assert(opus);
const t = opus.tokens,
  p = opus.pricesPerMtok;
assert.equal(t.cacheWriteTtl, "1h");
const worth =
  (t.cacheRead * p.cacheRead +
    t.input * p.input +
    t.output * p.output +
    t.cacheWrite * t.actual1hWritePerMtok) /
  1e6;
const parts = opus.percentagePointMerge.existing;
const pro =
  ((worth + sum(parts.map((s) => s.worthUsd))) /
    (opus.window.weekShare * 100 + sum(parts.map((s) => s.weeklyPp)))) *
  400;
close(low("p58"), pro, 1e-8, "Claude Pro original components");
assert.equal(
  ledgerRow("p58").sampleEffort,
  null,
  "pooled quota samples are not Max effort",
);
const max = source("claude-max5x-opus55-round1-2026-10-03.json").items[0];
const mt = max.observed.session.claudeOpus55;
const maxWorth =
  (mt.inputTokens * 4 +
    mt.outputTokens * 20 +
    mt.cacheReadTokens * 0.2 +
    mt.cacheWriteTokens * 8) /
  1e6;
const maxFraction = parseFloat(max.observed.limits.currentWeekAllModels) / 100;
close(
  low("p74"),
  (maxWorth / maxFraction) * 4,
  1e-8,
  "Claude Max original components",
);
// Repricing cannot establish whether the session consumed all of the weekly meter.
assert(ledgerRow("p74").method.includes("cannot confirm"));
const flash = source("community-issues-round1-2026-09-29.json").entries.find(
  (s) => s.id === "issue54-google-ai-pro-gemini38flash",
);
const b = source("gemini-weekly-round7-2026-09-21.json").items.find(
  (s) => s.id === "B_segment",
)?.observed;
assert(flash && b);
const fp = b.pricesUsed,
  bt = b.bTotal;
const flashWorth =
  flash.tokensM.input * fp.input +
  flash.tokensM.cacheRead * fp.cache +
  flash.tokensM.output * fp.output;
const localFlashWorth =
  (bt.uncachedIn * fp.input + bt.cachedIn * fp.cache + bt.out * fp.output) /
  1e6;
close(flashWorth, 204.915, 1e-8, "Flash original community token costs");
close(
  low("p61"),
  ((flashWorth + localFlashWorth) / (flash.weeklyPctDelta + bt.deltaPct)) * 400,
  1e-8,
  "Flash pooled estimate",
);
assert.deepEqual(ledgerRow("p61").sampleEfforts, ["Low", "Medium"]);
assert(
  ledgerRow("p59").historicalSnapshot,
  "unresolved source conflict cannot feed current comparisons",
);
assert.equal(ledgerRow("p59").sampleEffort, null);

// Promotion windows are inclusive and mutually exclusive with their replacement.
for (const [regularId, promoId] of [
  ["p50", "p51"],
  ["p53", "p54"],
  ["p56", "p57"],
]) {
  const regular = ledgerRow(regularId),
    promo = ledgerRow(promoId);
  assert(!allowanceActiveOn(promo, "2026-11-23"));
  for (const day of ["2026-11-24", "2026-12-06", "2026-12-24"]) {
    assert(allowanceActiveOn(promo, day));
    assert(!allowanceActiveOn(regular, day));
  }
  assert(!allowanceActiveOn(promo, "2026-12-25"));
  assert(allowanceActiveOn(regular, "2026-12-25"));
  assert(applyAllowanceReview(promo, null, "2026-12-25").inactiveAsOf);
}
const data = await loadIndex();
// The Flash promotion through 24 December has expired; the regular row is current.
assert.equal(data.capacity.find((r) => r.id === "p50")?.inactiveAsOf, false);
assert.equal(data.capacity.find((r) => r.id === "p51")?.inactiveAsOf, true);
console.log(
  `Audited all ${rows.size} allowances and ${projections.length} projections; replayed ${calculations} calculations, original sample corrections and promotion boundaries.`,
);
