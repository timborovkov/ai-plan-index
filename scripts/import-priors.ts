import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type { BenchmarkCost, ModelRun, TerminalRun } from "./data-types.ts";
import {
  assertBenchmarkLifecycle,
  historicalSnapshotForNewRow,
} from "./model-lifecycle.ts";

type BenchmarkId = keyof typeof targets;
export interface PriorsObservation {
  variantId: string;
  benchmarkId: string;
  value: number;
  costUsd?: number | null;
  sourceUrl: string;
  harness?: string | null;
  note?: string;
  observedAt?: string;
  details?: {
    users?: number;
    turns?: number;
    window?: string;
    perTurn?: Record<string, number>;
  };
}
export interface PriorsSnapshot {
  date?: string;
  generatedAt?: string;
  models: { id: string; name: string }[];
  variants: {
    id: string;
    modelId: string;
    effort: string;
    configuration?: unknown;
  }[];
  observations: PriorsObservation[];
}
interface ModelMapping {
  id: string;
  sourceName: string;
  model: string;
}
export interface ExistingBenchmarks {
  coding: BenchmarkCost[];
  terminal: TerminalRun[];
  leaderboard: ModelRun[];
}
type ImportIdentity = ModelRun & { benchmark: string; variant: string };

const key = (row: ModelRun) =>
  row.model
    .toLowerCase()
    .replace(/^claude /, "")
    .replace(/[^a-z0-9]/g, "") +
  "/" +
  row.effort.toLowerCase();
const efforts: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Xhigh",
  max: "Max",
  default: "Default",
  reasoning: "Reasoning",
  "non-reasoning": "Non-reasoning",
  none: "None",
  minimal: "Minimal",
};
const targets = {
  "aa-intelligence-index-v5.0.2": ["aaScore", "aaTask", "aaSource"],
  "aa-frontiercode-2-0": ["pass", "fcTask", "fcSource"],
  "aa-terminalbench-v4-1": null,
  "t3-cost-per-turn": "turnCost",
} as const;
const https = (value: unknown): value is string =>
  typeof value === "string" &&
  URL.canParse(value) &&
  new URL(value).protocol === "https:";

// Exact reviewed source IDs and names, exact benchmark versions, canonical variants.
// Never infer plan access or subscription allowances from a benchmark measurement.
export function importSnapshot(
  snapshot: PriorsSnapshot,
  mapping: ModelMapping[],
  existing: ExistingBenchmarks,
) {
  const coding = structuredClone(existing.coding),
    terminal = structuredClone(existing.terminal);
  const additions = [],
    skipped = [];
  const models = new Map(snapshot.models.map((m) => [m.id, m]));
  const variants = new Map(snapshot.variants.map((v) => [v.id, v]));
  const names = new Map<string, string>();
  const mappedKeys = new Set();
  for (const entry of mapping) {
    const mappedKey = key({ model: entry.model, effort: "" });
    if (
      names.has(entry.id) ||
      mappedKeys.has(mappedKey) ||
      models.get(entry.id)?.name !== entry.sourceName
    )
      throw new Error("Model identity changed or duplicated: " + entry.id);
    names.set(entry.id, entry.model);
    mappedKeys.add(mappedKey);
  }
  const current = new Map(coding.map((r) => [key(r), r]));
  const terminalKeys = new Set([...terminal, ...existing.leaderboard].map(key));
  const grouped = new Map<
    string,
    { identity: ImportIdentity; observation: PriorsObservation }[]
  >();
  for (const observation of snapshot.observations) {
    if (!(observation.benchmarkId in targets)) continue;
    const variant = variants.get(observation.variantId);
    if (!variant) continue;
    const model = names.get(variant.modelId);
    if (model === undefined) continue;
    const effort = efforts[variant.effort];
    const identity = {
      model,
      effort: effort || variant.effort,
      benchmark: observation.benchmarkId,
      variant: variant.id,
    };
    if (
      variant.id !== variant.modelId + "@" + variant.effort ||
      variant.configuration ||
      !effort
    ) {
      skipped.push({
        ...identity,
        reason: "Configured or unsupported effort variant",
      });
      continue;
    }
    const groupKey = key(identity) + "/" + observation.benchmarkId;
    const group = grouped.get(groupKey) ?? [];
    group.push({ identity, observation });
    grouped.set(groupKey, group);
  }
  for (const group of grouped.values()) {
    const { identity, observation: o } = group[0];
    const signature = (o: PriorsObservation) =>
      JSON.stringify([
        o.value,
        o.costUsd ?? null,
        o.sourceUrl,
        o.harness ?? null,
        o.benchmarkId === "t3-cost-per-turn" ? o.details : null,
      ]);
    if (group.some((g) => signature(g.observation) !== signature(o))) {
      skipped.push({
        ...identity,
        reason: "Conflicting source observations; review required",
      });
      continue;
    }
    if (
      !Number.isFinite(o.value) ||
      o.value < 0 ||
      (o.benchmarkId !== "t3-cost-per-turn" && o.value > 100) ||
      (o.costUsd != null && (!Number.isFinite(o.costUsd) || o.costUsd < 0)) ||
      !https(o.sourceUrl)
    ) {
      skipped.push({ ...identity, reason: "Invalid score, cost or source" });
      continue;
    }
    const rowKey = key(identity),
      fields = targets[o.benchmarkId as BenchmarkId];
    let imported: Partial<BenchmarkCost> | Omit<TerminalRun, keyof ModelRun>;
    let file: "coding" | "terminal-model-cards";
    if (fields === "turnCost") {
      // Telemetry costs are independent of benchmark scores. Keep the exact
      // model/effort, sample window and size; never borrow a neighboring effort.
      if (
        o.value <= 0 ||
        (o.costUsd != null && o.costUsd !== o.value) ||
        !Number.isInteger(o.details?.users) ||
        !Number.isInteger(o.details?.turns) ||
        (o.details?.users ?? 0) <= 0 ||
        (o.details?.turns ?? 0) <= 0 ||
        !o.details?.window
      ) {
        skipped.push({
          ...identity,
          reason: "Missing or inconsistent T3 sample",
        });
        continue;
      }
      const row = current.get(rowKey);
      if (row?.turnCost != null) {
        skipped.push({
          ...identity,
          reason:
            row.turnCost === o.value
              ? "Already indexed"
              : "Existing T3 cost differs; review required",
        });
        continue;
      }
      imported = {
        turnCost: o.value,
        turnSource: o.sourceUrl,
        turnObservedAt: o.observedAt,
        turnSample: {
          ...o.details,
          note: o.note || "API list-price estimate from T3 token telemetry",
        },
      };
      if (row) Object.assign(row, imported);
      else {
        const next = {
          model: identity.model,
          effort: identity.effort,
          ...imported,
          ...historicalSnapshotForNewRow(identity.model),
        };
        coding.push(next);
        current.set(rowKey, next);
      }
      file = "coding";
    } else if (!fields) {
      if (terminalKeys.has(rowKey)) {
        skipped.push({
          ...identity,
          reason: "Preserved existing Terminal result or leaderboard fallback",
        });
        continue;
      }
      if (!o.harness) {
        skipped.push({ ...identity, reason: "Missing Terminal harness" });
        continue;
      }
      imported = {
        fraction: o.value / 100,
        costPerTrial: o.costUsd ?? null,
        harness: o.harness,
        source: o.sourceUrl,
      };
      terminal.push({
        model: identity.model,
        effort: identity.effort,
        ...imported,
        ...historicalSnapshotForNewRow(identity.model),
      });
      terminalKeys.add(rowKey);
      file = "terminal-model-cards";
    } else {
      const [score, cost, source] = fields,
        row = current.get(rowKey);
      // A new cost must never be attached to a score from a different run.
      if (row?.[score] != null || row?.[cost] != null) {
        const differs =
          row?.[score] !== o.value ||
          (row?.[cost] ?? null) !== (o.costUsd ?? null);
        skipped.push({
          ...identity,
          reason: differs
            ? "Existing score/cost pair differs; review required"
            : "Already indexed",
        });
        continue;
      }
      imported = {
        [score]: o.value,
        [cost]: o.costUsd ?? null,
        [source]: o.sourceUrl,
      };
      if (row) Object.assign(row, imported);
      else {
        const next = {
          model: identity.model,
          effort: identity.effort,
          ...imported,
          ...historicalSnapshotForNewRow(identity.model),
        };
        coding.push(next);
        current.set(rowKey, next);
      }
      file = "coding";
    }
    additions.push({
      file: "data/benchmarks/" + file + ".json",
      model: identity.model,
      effort: identity.effort,
      fields: imported,
      observation: o,
    });
  }
  return { coding, terminal, additions, skipped };
}

async function main() {
  const args = process.argv.slice(2),
    snapshotPath = args[0];
  if (!snapshotPath || snapshotPath.startsWith("--"))
    throw new Error(
      "Usage: bun scripts/import-priors.ts snapshot.json[.gz] [--apply] [--report path]",
    );
  if (
    args
      .slice(1)
      .some(
        (a, i) =>
          !["--apply", "--report"].includes(a) && args[i] !== "--report",
      )
  )
    throw new Error("Unknown argument");
  const raw = await readFile(snapshotPath),
    snapshot = JSON.parse(
      (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString(),
    );
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date) || !snapshot.generatedAt)
    throw new Error("Missing snapshot provenance");
  const read = async (path: string) =>
    JSON.parse(
      await readFile(
        new URL("../data/" + path + ".json", import.meta.url),
        "utf8",
      ),
    );
  const mapping = await read("imports/priors-model-map");
  const result = importSnapshot(snapshot, mapping, {
    coding: await read("benchmarks/coding"),
    terminal: await read("benchmarks/terminal-model-cards"),
    leaderboard: await read("benchmarks/terminal-leaderboard"),
  });
  assertBenchmarkLifecycle(result.coding, "coding");
  assertBenchmarkLifecycle(result.terminal, "terminal-model-cards");
  const report = {
    source: "https://github.com/adamholter/priors",
    snapshotUrl:
      "https://raw.githubusercontent.com/adamholter/priors/main/data/snapshots/latest.json.gz",
    snapshotDate: snapshot.date,
    generatedAt: snapshot.generatedAt,
    sha256: createHash("sha256").update(raw).digest("hex"),
    mappingSha256: createHash("sha256")
      .update(JSON.stringify(mapping))
      .digest("hex"),
    policy:
      "Fill missing canonical score/cost pairs and exact-effort T3 telemetry costs. Preserve existing measurements and leaderboard fallbacks. No inferred allowances or plan access.",
    additions: result.additions,
    skipped: result.skipped,
  };
  const reportIndex = args.indexOf("--report");
  if (reportIndex >= 0) {
    const path = args[reportIndex + 1];
    if (!path || path.startsWith("--")) throw new Error("Missing report path");
    await writeFile(path, JSON.stringify(report, null, 2) + "\n", {
      flag: args.includes("--apply") ? "wx" : "w",
    });
  }
  if (args.includes("--apply")) {
    if (reportIndex < 0)
      throw new Error("--apply requires --report to retain provenance");
    for (const [file, rows] of [
      ["coding", result.coding],
      ["terminal-model-cards", result.terminal],
    ] as const)
      await writeFile(
        new URL("../data/benchmarks/" + file + ".json", import.meta.url),
        JSON.stringify(rows, null, 2) + "\n",
      );
  }
  console.log(
    JSON.stringify(
      {
        mode: args.includes("--apply") ? "applied" : "dry-run",
        snapshot: snapshot.date,
        additions: result.additions.length,
        skipped: result.skipped.length,
        models: [...new Set(result.additions.map((a) => a.model))],
      },
      null,
      2,
    ),
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await main();
