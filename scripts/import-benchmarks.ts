import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";

import type { FeedBenchmark, FeedResult } from "./data-types.ts";

// Builds data/benchmarks/feed.json from a MyPriors snapshot: the reviewed
// benchmarks in data/imports/benchmark-feed-config.json, for the models this
// index covers. Scores keep their published units (percent, rating or index
// points). Costs are only kept where the source states one for that exact run.
// A benchmark result never establishes plan access or an allowance.

interface SnapshotBenchmark {
  id: string;
  name: string;
  url: string;
  description?: string;
  unit: string;
  higherIsBetter?: boolean;
  sourceId: string;
}
interface Snapshot {
  date: string;
  models: { id: string; name: string }[];
  variants: {
    id: string;
    modelId: string;
    effort: string;
    configuration?: unknown;
  }[];
  benchmarks: SnapshotBenchmark[];
  observations: {
    variantId: string;
    benchmarkId: string;
    value: number;
    costUsd?: number | null;
    sourceUrl: string;
    note?: string;
    observedAt?: string;
  }[];
}
interface FeedConfig {
  models: { id: string; sourceName: string; model: string }[];
  benchmarks: { id: string; family: FeedBenchmark["family"]; name?: string }[];
}

const efforts: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Xhigh",
  max: "Max",
  default: "Default",
  reasoning: "Reasoning",
  "non-reasoning": "Non-reasoning",
};
export const minimumModels = 10;
// The snapshot's notes are written for its maintainers; reword the
// shorthand a reader of the leaderboard would not follow.
const noteRewrites: [RegExp, string | ((...m: string[]) => string)][] = [
  [/^deprecated on AA$/, "Retired from the Artificial Analysis leaderboard"],
  [
    /^type CoT; ARC-AGI-2 semi-private$/,
    "Reasoning run on the semi-private test set",
  ],
  [
    /^effort unspecified; attributed to max$/,
    "Reasoning level not published; listed as Max",
  ],
  [
    /^one score per model, shown at (\w+)$/,
    (_, level) =>
      "The publisher reports one score per model; listed at " +
      (efforts[level] ?? level),
  ],
  [
    /; own cost a task; carried from /,
    "; its own cost per task; carried over from ",
  ],
  [/^Epoch AI \(CC BY\); /, "Epoch AI (CC BY) · "],
];
export function readableNote(note: string) {
  let text = note;
  for (const [pattern, replacement] of noteRewrites)
    text = text.replace(pattern, replacement as string);
  return text;
}
const units = new Set(["percent", "elo", "score"]);
const https = (value: unknown): value is string =>
  typeof value === "string" &&
  URL.canParse(value) &&
  new URL(value).protocol === "https:";

export function buildFeed(snapshot: Snapshot, config: FeedConfig) {
  const models = new Map(snapshot.models.map((m) => [m.id, m]));
  const names = new Map<string, string>();
  const seen = new Set<string>();
  for (const entry of config.models) {
    if (
      names.has(entry.id) ||
      seen.has(entry.model) ||
      models.get(entry.id)?.name !== entry.sourceName
    )
      throw new Error("Model identity changed or duplicated: " + entry.id);
    names.set(entry.id, entry.model);
    seen.add(entry.model);
  }
  const catalog = new Map(snapshot.benchmarks.map((b) => [b.id, b]));
  const benchmarks: FeedBenchmark[] = config.benchmarks.map(
    ({ id, family, name }) => {
      const b = catalog.get(id);
      if (!b) throw new Error("Benchmark missing from snapshot: " + id);
      if (!units.has(b.unit) || b.higherIsBetter === false || !https(b.url))
        throw new Error("Unsupported benchmark definition: " + id);
      return {
        id,
        name: name ?? b.name,
        family,
        unit: b.unit as FeedBenchmark["unit"],
        source: b.url,
        measures: b.description ?? "",
      };
    },
  );
  const wanted = new Map(benchmarks.map((b) => [b.id, b]));
  const variants = new Map(snapshot.variants.map((v) => [v.id, v]));
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };
  const grouped = new Map<string, FeedResult[]>();
  for (const o of snapshot.observations) {
    const benchmark = wanted.get(o.benchmarkId);
    if (!benchmark) continue;
    const variant = variants.get(o.variantId);
    const model = variant && names.get(variant.modelId);
    if (!variant || !model) continue;
    const effort = efforts[variant.effort];
    // Canonical model@effort variants only; configured runs need review.
    if (
      !effort ||
      variant.configuration ||
      variant.id !== variant.modelId + "@" + variant.effort
    ) {
      skip("Configured or unsupported effort variant");
      continue;
    }
    if (
      !Number.isFinite(o.value) ||
      o.value < 0 ||
      (benchmark.unit === "percent" && o.value > 100) ||
      (o.costUsd != null && (!Number.isFinite(o.costUsd) || o.costUsd < 0)) ||
      !https(o.sourceUrl)
    ) {
      skip("Invalid score, cost or source");
      continue;
    }
    const row: FeedResult = {
      benchmark: benchmark.id,
      model,
      effort,
      score: o.value,
      cost: o.costUsd ?? null,
      source: o.sourceUrl,
      observedAt: o.observedAt ?? snapshot.date,
      ...(o.note ? { note: readableNote(o.note) } : {}),
    };
    const key = [row.benchmark, row.model, row.effort].join("|");
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  const results: FeedResult[] = [];
  for (const rows of grouped.values()) {
    // The latest observation wins; same-day disagreements need review.
    const latest = rows.reduce((a, b) => (b.observedAt > a.observedAt ? b : a));
    const sameDay = rows.filter((r) => r.observedAt === latest.observedAt);
    if (
      sameDay.some((r) => r.score !== latest.score || r.cost !== latest.cost)
    ) {
      skip("Conflicting same-day observations");
      continue;
    }
    results.push(latest);
  }
  results.sort(
    (a, b) =>
      a.benchmark.localeCompare(b.benchmark) ||
      a.model.localeCompare(b.model) ||
      a.effort.localeCompare(b.effort),
  );
  // A leaderboard of a handful of models says little; drop the benchmark
  // from the config instead of publishing it.
  // Zeros count as results but rank nothing: a board where most models
  // score 0 is a tie, not a leaderboard.
  const thin = benchmarks.filter(
    (b) =>
      new Set(
        results
          .filter((r) => r.benchmark === b.id && r.score > 0)
          .map((r) => r.model),
      ).size < minimumModels,
  );
  if (thin.length)
    throw new Error(
      "Fewer than " +
        minimumModels +
        " indexed models with a non-zero result for " +
        thin.map((b) => b.id).join(", "),
    );
  return { benchmarks, results, skipped };
}

if (import.meta.main) {
  const [path, ...flags] = process.argv.slice(2);
  if (!path)
    throw new Error(
      "Usage: bun run import:benchmarks <latest.json.gz | snapshot.json> [--apply]",
    );
  const raw = await readFile(path);
  const parsed: Snapshot | { snapshot: Snapshot } = JSON.parse(
    (path.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"),
  );
  // The live API wraps the same snapshot in an envelope and is usually a few
  // hours ahead of the published archive.
  const live = "snapshot" in parsed;
  const snapshot = live ? parsed.snapshot : parsed;
  const configUrl = new URL(
    "../data/imports/benchmark-feed-config.json",
    import.meta.url,
  );
  const config: FeedConfig = JSON.parse(await readFile(configUrl, "utf8"));
  const { benchmarks, results, skipped } = buildFeed(snapshot, config);
  const feed = {
    snapshot: {
      source: live
        ? "https://www.mypriors.com/api/snapshot"
        : "https://raw.githubusercontent.com/adamholter/priors/main/data/snapshots/latest.json.gz",
      date: snapshot.date,
      sha256: createHash("sha256").update(raw).digest("hex"),
    },
    benchmarks,
    results,
  };
  console.log(
    benchmarks.length +
      " benchmarks, " +
      results.length +
      " results, " +
      new Set(results.map((r) => r.model)).size +
      " models.",
  );
  console.log("Skipped:", skipped);
  if (flags.includes("--apply")) {
    await writeFile(
      new URL("../data/benchmarks/feed.json", import.meta.url),
      JSON.stringify(feed, null, 2) + "\n",
    );
    console.log("Wrote data/benchmarks/feed.json");
  }
}
