import { sharedAllowanceProjections } from "./shared-allowances.ts";
import { planCategories } from "./data-types.ts";
import type { ModelRun, SourceIndex } from "./data-types.ts";
import { readFile } from "node:fs/promises";
import {
  applyAllowanceReview,
  allowanceReviewPolicy,
} from "./allowance-audit.ts";
import { modelLifecycleError, supersededModels } from "./model-lifecycle.ts";

const files = {
  index: "index",
  catalog: "plans",
  planInclusions: "plan-features",
  allowances: "allowances",
  allowanceReviews: "allowance-reviews",
  models: "model-rates",
  credits: "credits",
  agents: "cloud-agents",
  sources: "sources",
  methodology: "methodology",
  changes: "changes",
  subscriptionEstimates: "subscription-estimates",
  sharedAllowances: "shared-allowances",
  benchmarkCosts: "benchmarks/coding",
  codingAgentIndex: "benchmarks/coding-agent-index",
  leaderboard: "benchmarks/terminal-leaderboard",
  aaTerminalRuns: "benchmarks/terminal-model-cards",
  additionalRuns: "benchmarks/terminal-additional",
  ramp: "benchmarks/ramp",
  deepswe: "benchmarks/deepswe",
  intelligence51: "benchmarks/intelligence-v51",
  benchmarkFeed: "benchmarks/feed",
  benchmarkBlends: "benchmarks/blends",
  openWeights: "open-weights",
} satisfies Record<keyof SourceIndex, string>;

function requireData(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function unique<T>(records: T[], key: (row: T) => string, filename: string) {
  const keys = new Set();
  for (const row of records) {
    const value = key(row);
    requireData(
      typeof value === "string" && value.length && !keys.has(value),
      filename + ": missing or duplicate key " + value,
    );
    keys.add(value);
  }
}

function source(url: string | null | undefined, record: string) {
  requireData(
    typeof url === "string" &&
      URL.canParse(url) &&
      new URL(url).protocol === "https:",
    record + ": invalid source " + url,
  );
}

function number(value: unknown, record: string): asserts value is number {
  requireData(
    typeof value === "number" && Number.isFinite(value) && value >= 0,
    record + ": invalid number " + value,
  );
}

export async function loadIndex() {
  const entries = await Promise.all(
    Object.entries(files).map(async ([key, name]) => {
      const url = new URL("../data/" + name + ".json", import.meta.url);
      try {
        return [key, JSON.parse(await readFile(url, "utf8"))];
      } catch (error) {
        throw new Error(
          name +
            ".json: " +
            (error instanceof Error ? error.message : String(error)),
        );
      }
    }),
  );
  const {
    index,
    catalog,
    planInclusions,
    allowances,
    allowanceReviews,
    models,
    credits,
    agents,
    sources,
    methodology,
    changes,
    benchmarkCosts,
    codingAgentIndex,
    subscriptionEstimates,
    sharedAllowances,
    leaderboard,
    aaTerminalRuns,
    additionalRuns,
    ramp,
    deepswe,
    intelligence51,
    benchmarkFeed,
    benchmarkBlends,
    openWeights,
  } = Object.fromEntries(entries) as SourceIndex;
  requireData(
    /^\d{4}-\d{2}-\d{2}$/.test(index.updated) &&
      new Date(index.updated).toISOString().slice(0, 10) === index.updated,
    "Invalid snapshot date",
  );
  unique(catalog, (r) => r.name, "plans");
  for (const plan of catalog) {
    requireData(
      (planCategories as readonly string[]).includes(plan.cat),
      plan.name + ": unknown category " + plan.cat,
    );
    requireData(
      plan.personalAgent === undefined ||
        (typeof plan.personalAgent === "string" && plan.personalAgent !== ""),
      plan.name + ": invalid personal agent",
    );
  }
  unique(allowances, (r) => r.id, "allowances");
  unique(allowanceReviews, (r) => r.id, "allowance-reviews");
  for (const review of allowanceReviews) {
    requireData(
      allowances.some((r) => r.id === review.id) ||
        subscriptionEstimates.some(
          (r) => "projection:" + r.model === review.id,
        ),
      "Unknown allowance review " + review.id,
    );
    source(review.source, review.id);
    for (const date of [
      review.reviewedOn,
      review.sampledOn,
      review.sourceDataOn,
    ].filter((value) => value != null))
      requireData(
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
          new Date(date).toISOString().slice(0, 10) === date &&
          date <= index.updated,
        "Invalid review date " + review.id,
      );
    requireData(
      review.reviewedOn &&
        review.monthlyBasis &&
        ["documented", "limited", "needs-review"].includes(review.status) &&
        Array.isArray(review.issues) &&
        (!review.sampledOn || review.sampledOn <= review.reviewedOn),
      "Invalid allowance review " + review.id,
    );
    if (review.uncertaintyFraction != null)
      requireData(
        review.uncertaintyFraction > 0 && review.uncertaintyFraction < 1,
        "Invalid uncertainty " + review.id,
      );
  }
  const reviews = new Map(allowanceReviews.map((r) => [r.id, r]));
  unique(models, (r) => r.id, "model-rates");
  const modelEffort = (r: ModelRun) =>
    r.model
      .toLowerCase()
      .replace(/^claude /, "")
      .replace(/[^a-z0-9]/g, "") +
    "/" +
    r.effort.toLowerCase();
  unique(benchmarkCosts, modelEffort, "benchmarks/coding");
  unique(
    codingAgentIndex,
    (r) => modelEffort(r) + "/" + r.harness,
    "coding-agent-index",
  );
  for (const run of codingAgentIndex) {
    source(run.source, run.model);
    requireData(
      run.harness && run.checked && run.precision,
      "Missing index provenance for " + run.model,
    );
    for (const score of [run.score, ...Object.values(run.components)]) {
      number(score, run.model);
      requireData(score <= 100, "Invalid coding index score for " + run.model);
    }
    requireData(
      Math.abs(
        run.score -
          Object.values(run.components).reduce((a, b) => a + b, 0) / 3,
      ) <= 1,
      "Index and components disagree beyond published rounding for " +
        run.model,
    );
    if (run.costPerTask != null) number(run.costPerTask, run.model);
  }
  unique(aaTerminalRuns, modelEffort, "benchmarks/terminal-model-cards");
  unique(intelligence51, modelEffort, "benchmarks/intelligence-v51");
  for (const row of intelligence51) {
    source(row.source, row.model);
    number(row.score, row.model);
    requireData(
      row.score <= 100 && row.configuration,
      "Invalid Intelligence Index v5.1 result for " + row.model,
    );
    if (row.costPerTask != null) number(row.costPerTask, row.model);
  }
  const feedIds = new Set<string>();
  for (const benchmark of benchmarkFeed.benchmarks) {
    requireData(
      !feedIds.has(benchmark.id) &&
        ["index", "work", "gdpx", "domain", "agentic", "reasoning"].includes(
          benchmark.family,
        ) &&
        ["percent", "elo", "score"].includes(benchmark.unit) &&
        benchmark.name,
      "benchmarks/feed: invalid benchmark " + benchmark.id,
    );
    source(benchmark.source, benchmark.id);
    feedIds.add(benchmark.id);
  }
  unique(
    benchmarkFeed.results,
    (r) => [r.benchmark, r.model, r.effort].join("|"),
    "benchmarks/feed",
  );
  for (const row of benchmarkFeed.results) {
    const record = row.benchmark + " " + row.model + " " + row.effort;
    const benchmark = benchmarkFeed.benchmarks.find(
      (b) => b.id === row.benchmark,
    );
    requireData(benchmark, record + ": unknown benchmark");
    number(row.score, record);
    requireData(
      benchmark.unit !== "percent" || row.score <= 100,
      record + ": percentage above 100",
    );
    if (row.cost != null) number(row.cost, record);
    source(row.source, record);
  }
  for (const benchmark of benchmarkFeed.benchmarks)
    requireData(
      new Set(
        benchmarkFeed.results
          .filter((r) => r.benchmark === benchmark.id && r.score > 0)
          .map((r) => r.model),
      ).size >= 10,
      "benchmarks/feed: " +
        benchmark.id +
        " has fewer than 10 models with a non-zero result",
    );
  // Blend components name feed benchmarks or benchmarks indexed elsewhere.
  const indexed = [
    "frontier",
    "terminal",
    "atlas",
    "ramp",
    "deepswe",
    "codingIndex",
    "intelligence",
    "intelligence51",
  ];
  unique(benchmarkBlends, (b) => b.id, "benchmarks/blends");
  for (const blend of benchmarkBlends) {
    requireData(
      blend.name &&
        blend.question &&
        blend.components.length >= 2 &&
        new Set(blend.components).size === blend.components.length &&
        blend.components.every(
          (id) => feedIds.has(id) || indexed.includes(id),
        ) &&
        Number.isInteger(blend.minimum) &&
        blend.minimum >= 2 &&
        blend.minimum <= blend.components.length,
      "benchmarks/blends: invalid blend " + blend.id,
    );
  }
  for (const [name, rows] of Object.entries({ ramp, deepswe })) {
    unique(rows, modelEffort, name);
    for (const row of rows) {
      if (row.reportedPercent != null) {
        requireData(
          name === "deepswe" &&
            row.publisher &&
            row.effort &&
            row.passed == null &&
            row.attempts == null,
          name + ": invalid reported result for " + row.model,
        );
        source(row.source, row.model);
        number(row.reportedPercent, row.model);
        requireData(
          row.reportedPercent <= 100,
          "Pass rate exceeds 100 for " + row.model,
        );
        if (row.costPerAttempt != null) number(row.costPerAttempt, row.model);
        continue;
      }
      requireData(
        row.harness &&
          row.effort &&
          row.attempts != null &&
          Number.isInteger(row.attempts) &&
          row.attempts > 0 &&
          row.passed != null &&
          Number.isInteger(row.passed) &&
          row.passed >= 0 &&
          row.passed <= row.attempts,
        name + ": invalid trial counts for " + row.model,
      );
      number(row.costPerAttempt, name + "/" + row.model);
    }
  }
  const plans = new Map(catalog.map((plan) => [plan.name, plan]));
  const planFor = (name: string) => {
    const plan = plans.get(name) || plans.get(index.planAliases[name]);
    requireData(plan, "Unknown plan " + name);
    return plan;
  };
  for (const names of Object.values(index.comparisons))
    for (const name of names) planFor(name);
  for (const plan of catalog) {
    source(plan.src, plan.name);
    if (plan.price !== null) number(plan.price, plan.name);
    if (plan.modelAccess) {
      source(plan.modelAccess.source, plan.name + " model access");
      requireData(
        /^\d{4}-\d{2}-\d{2}$/.test(plan.modelAccess.checked) &&
          plan.modelAccess.checked <= index.updated &&
          plan.modelAccess.note &&
          Array.isArray(plan.modelAccess.included),
        plan.name + ": missing model access provenance",
      );
      unique(
        [
          ...plan.modelAccess.included,
          ...(plan.modelAccess.extraUsage || []),
          ...(plan.modelAccess.unavailable || []),
        ].map((model) => ({ model })),
        (r) => modelEffort({ ...r, effort: "" }),
        plan.name + " model access",
      );
    }
  }
  for (const [name, sections] of Object.entries(planInclusions)) {
    planFor(name);
    for (const section of Object.values(sections)) {
      requireData(section.sources?.length, name + ": missing feature evidence");
      for (const [, url] of section.sources) source(url, name);
    }
  }
  for (const row of models) {
    source(row.rateSource, row.id);
    for (const field of ["input", "cache", "output"] as const)
      if (row[field] != null) number(row[field], row.id);
  }
  for (const row of benchmarkCosts) {
    for (const [field, citation] of [
      ["fcTask", "fcSource"],
      ["pass", "fcSource"],
      ["aaTask", "aaSource"],
      ["aaScore", "aaSource"],
      ["turnCost", "turnSource"],
    ] as const) {
      if (row[field] == null) continue;
      number(row[field], row.model + "/" + field);
      source(row[citation], row.model + "/" + field);
    }
  }
  for (const row of allowances) {
    for (const field of ["validFrom", "validThrough"] as const)
      if (row[field])
        requireData(
          /^\d{4}-\d{2}-\d{2}$/.test(row[field]) &&
            new Date(row[field]).toISOString().slice(0, 10) === row[field],
          row.id + ": invalid " + field,
        );
    requireData(
      !row.validFrom || !row.validThrough || row.validFrom <= row.validThrough,
      row.id + ": inverted allowance dates",
    );
    if (row.publishedRequests) {
      const requests = row.publishedRequests;
      number(requests.fiveHour, row.id + "/publishedRequests.fiveHour");
      number(requests.monthly, row.id + "/publishedRequests.monthly");
      source(requests.source, row.id + "/publishedRequests");
      requireData(
        requests.fiveHour > 0 &&
          requests.monthly >= requests.fiveHour &&
          /^\d{4}-\d{2}-\d{2}$/.test(requests.checked),
        row.id + ": invalid published request estimate",
      );
    }
    if (row.alternativeTo) {
      const primary = allowances.find((r) => r.id === row.alternativeTo);
      requireData(
        primary &&
          !primary.alternativeTo &&
          primary.plan === row.plan &&
          primary.model === row.model,
        row.id + ": invalid alternative allowance reference",
      );
    }
    if (row.sampleEfforts)
      requireData(
        !row.sampleEffort &&
          Array.isArray(row.sampleEfforts) &&
          row.sampleEfforts.length > 1 &&
          row.sampleEfforts.every((e) => typeof e === "string" && e),
        row.id + ": invalid mixed-effort sample",
      );
  }
  const capacity = allowances.map((row) => {
    const plan = planFor(row.plan);
    source(row.source, row.id);
    if (row.low !== null || row.high !== null) {
      number(row.low, row.id);
      number(row.high, row.id);
      requireData(row.high >= row.low, row.id + ": inverted allowance range");
    }
    return applyAllowanceReview(
      {
        price: plan.price,
        cloud: plan.cloud,
        planSource: plan.src,
        ...row,
        plan: plan.name,
      },
      reviews.get(row.id),
      index.updated,
    );
  });
  // These are workload-transfer assumptions, not new measurements or fixed pools.
  // Keep them separate from the allowance ledger and its historical samples.
  unique(subscriptionEstimates, (r) => r.model, "subscription-estimates");
  const subscriptionProjections = subscriptionEstimates.flatMap((estimate) => {
    source(estimate.source, estimate.model);
    source(estimate.terms, estimate.model);
    for (const mix of [
      estimate.mixedUsage,
      ...estimate.plans.map((entry) => entry.mixedUsage),
    ]) {
      if (!mix) continue;
      requireData(
        mix.label &&
          mix.note &&
          mix.weeksPerMonth > 0 &&
          Array.isArray(mix.components) &&
          mix.components.length > 1,
        estimate.model + ": invalid mixed usage",
      );
      requireData(
        Math.abs(mix.components.reduce((sum, c) => sum + c.quotaShare, 0) - 1) <
          1e-9,
        estimate.model + ": mixed quota must total 100%",
      );
      for (const component of mix.components)
        requireData(
          component.model &&
            component.quotaShare > 0 &&
            component.weeklyApiValue > 0,
          estimate.model + ": invalid mixed component",
        );
    }
    requireData(
      /^\d{4}-\d{2}-\d{2}$/.test(estimate.checked) &&
        new Date(estimate.checked).toISOString().slice(0, 10) ===
          estimate.checked &&
        estimate.checked <= index.updated &&
        estimate.period &&
        estimate.sample &&
        estimate.tokenMix &&
        estimate.limitations &&
        Array.isArray(estimate.plans) &&
        estimate.plans.length,
      estimate.model + ": missing subscription estimate provenance",
    );
    return estimate.plans.map((entry) => {
      const plan = planFor(entry.plan);
      requireData(
        entry.monthlyFee === plan.price && entry.monthlyFee > 0,
        entry.plan + ": subscription price changed; recheck value ratio",
      );
      requireData(
        Number.isFinite(entry.apiValueRatio) && entry.apiValueRatio > 0,
        entry.plan + ": invalid subscription value ratio",
      );
      // A tier-scaled entry overrides the estimate's provenance, and has to
      // say that it is not a measurement. A plan's own mixed-usage split only
      // rearranges that plan's measured ratios, so it does not count.
      const overrides = entry.basis || entry.sample;
      requireData(
        !overrides ||
          (entry.provisional &&
            entry.basis?.trim() &&
            entry.sample?.trim() &&
            entry.limitations?.trim()),
        entry.plan +
          ": a plan-level subscription estimate must be provisional with its own basis, sample and limitations",
      );
      const allowance = entry.monthlyFee * entry.apiValueRatio;
      const cross = entry.crossCheck;
      if (cross) {
        source(cross.source, entry.plan + " cross-check");
        requireData(
          Number.isFinite(cross.monthlyValue) &&
            cross.monthlyValue > 0 &&
            cross.publisher?.trim() &&
            cross.note?.trim() &&
            ["measured", "derived"].includes(cross.basis) &&
            (cross.confirmed === null ||
              (/^\d{4}-\d{2}-\d{2}$/.test(cross.confirmed) &&
                cross.confirmed <= index.updated)),
          entry.plan + "/" + estimate.model + ": invalid cross-check",
        );
      }
      // Two sourced readings bound the estimate; neither end is invented.
      const readings = cross ? [allowance, cross.monthlyValue] : [allowance];
      return applyAllowanceReview(
        {
          ...estimate,
          ...entry,
          plans: undefined,
          workloadModel: estimate.model,
          price: plan.price,
          planSource: plan.src,
          category: "modeled",
          projectionBasis: "subscription-value-ratio" as const,
          fixedAllowance: false,
          sampleEffort: null,
          low: Math.min(...readings),
          high: Math.max(...readings),
          basis: entry.basis || estimate.basis || "Priors · " + estimate.period,
        },
        reviews.get("projection:" + estimate.model),
        index.updated,
      );
    });
  });
  unique(
    subscriptionProjections,
    (r) => r.plan + "/" + r.model,
    "subscription-estimates",
  );
  for (const row of capacity) {
    if (!row.provisional) continue;
    requireData(
      typeof row.basis === "string" && row.basis.trim().length > 0,
      row.id + ": provisional allowance needs a basis",
    );
  }
  for (const estimate of subscriptionEstimates) {
    if (!estimate.provisional) continue;
    requireData(
      typeof estimate.basis === "string" && estimate.basis.trim().length > 0,
      estimate.model + ": provisional subscription estimate needs a basis",
    );
  }
  requireData(
    subscriptionProjections.filter((row) => row.provisional).length ===
      subscriptionEstimates.reduce(
        (count, estimate) =>
          count +
          estimate.plans.filter(
            (entry) => estimate.provisional || entry.provisional,
          ).length,
        0,
      ),
    "provisional subscription estimates must keep the flag on every plan projection",
  );
  requireData(
    subscriptionProjections.filter((row) => row.historicalSnapshot).length ===
      subscriptionEstimates
        .filter((estimate) => estimate.historicalSnapshot)
        .reduce((count, estimate) => count + estimate.plans.length, 0),
    "historical subscription estimates must keep the flag on every plan projection",
  );
  for (const [label, rows] of [
    ["coding", benchmarkCosts],
    ["coding-agent-index", codingAgentIndex],
    ["terminal-model-cards", aaTerminalRuns],
    ["ramp", ramp],
    ["deepswe", deepswe],
    ["intelligence-v51", intelligence51],
    ["terminal-leaderboard", leaderboard],
    ["subscription-estimates", subscriptionEstimates],
  ] as const) {
    const error = modelLifecycleError(rows, label);
    if (error) requireData(false, error);
  }
  for (const row of capacity) {
    if (!supersededModels.includes(row.model)) continue;
    if (row.id === "zed-pro" || row.plan === "Zed Pro") continue;
    // Factory and Devin still list the 5.5 models and not 5.6.
    if (row.model === "Opus 5.5" && /^(Factory|Devin) /.test(row.plan))
      continue;
    requireData(
      row.historicalSnapshot,
      row.id +
        ": superseded " +
        row.model +
        " allowance on " +
        row.plan +
        " must be historical",
    );
  }
  unique(sharedAllowances, (r) => r.id, "shared-allowances");
  const sharedPoolProjections = sharedAllowanceProjections(
    sharedAllowances,
    capacity,
    catalog,
    index.updated,
  );
  for (const preset of Object.values(index.presets)) {
    for (const id of preset)
      requireData(
        capacity.some((row) => row.id === id),
        "Unknown preset allowance " + id,
      );
  }
  for (const url of Object.values(sources)) source(url, "sources");
  // The change log is hand-written: every line is dated within the snapshot,
  // newest first, and any plan it names must exist.
  requireData(Array.isArray(changes), "changes: expected a list");
  changes.forEach((note, i) => {
    const record = "changes[" + i + "]";
    requireData(
      /^\d{4}-\d{2}-\d{2}$/.test(note.date) &&
        new Date(note.date).toISOString().slice(0, 10) === note.date &&
        note.date <= index.updated,
      record + ": invalid or future date " + note.date,
    );
    requireData(
      i === 0 || note.date <= changes[i - 1].date,
      record + ": list changes newest first",
    );
    for (const key of ["subject", "change"] as const)
      requireData(
        typeof note[key] === "string" &&
          note[key].trim() === note[key] &&
          note[key],
        record + ": missing " + key,
      );
    requireData(
      note.plan === undefined ||
        catalog.some((plan) => plan.name === note.plan),
      record + ": unknown plan " + note.plan,
    );
  });
  for (const note of methodology)
    for (const ref of note.links)
      source(ref.url || sources[ref.source ?? ""], note.title);
  // Licence status decides which side of the subscription-versus-open-model
  // comparison a model sits on, so every flag carries its own citation.
  requireData(
    /^\d{4}-\d{2}-\d{2}$/.test(openWeights.checked) &&
      openWeights.checked <= index.updated &&
      Array.isArray(openWeights.models),
    "open-weights: invalid check date or model list",
  );
  // Alias spellings ("Opus 5.5", "Claude Opus 5.5") may both be listed, but
  // they must agree.
  const weightFlags = new Map<string, boolean>();
  for (const row of openWeights.models) {
    const key = modelEffort({ model: row.model, effort: "" });
    requireData(
      !weightFlags.has(key) || weightFlags.get(key) === row.openWeights,
      "open-weights: conflicting records for " + row.model,
    );
    weightFlags.set(key, row.openWeights);
  }
  for (const row of openWeights.models) {
    source(row.source, "open-weights/" + row.model);
    requireData(
      typeof row.openWeights === "boolean" && row.license,
      "open-weights: incomplete record for " + row.model,
    );
  }
  const benchRows = additionalRuns.map((r) => {
    source(r.source, r.model);
    number(r.score, r.model);
    return [r.model, r.harness, r.score, r.source] satisfies [
      string,
      string,
      number,
      string,
    ];
  });
  const terminalTrials = leaderboard.flatMap((r) => {
    number(r.solved, r.model);
    number(r.cost, r.model);
    requireData(
      Number.isInteger(r.trials) &&
        r.trials > 0 &&
        Number.isInteger(r.solved) &&
        r.solved <= r.trials,
      "Invalid trial counts for " + r.model,
    );
    if (r.displayModel && r.displayHarness)
      benchRows.push([
        r.displayModel,
        r.displayHarness,
        Number(((100 * r.solved) / r.trials).toFixed(1)),
        sources.terminalSource,
      ]);
    if (r.historicalSnapshot) return [];
    return [
      [r.model, r.effort, r.harness, r.solved, r.trials, r.cost] satisfies [
        string,
        string,
        string,
        number,
        number,
        number,
      ],
    ];
  });
  for (const run of aaTerminalRuns) {
    source(run.source, run.model);
    number(run.fraction, run.model);
    requireData(run.fraction <= 1, "Invalid success fraction for " + run.model);
    if (run.costPerTrial != null) number(run.costPerTrial, run.model);
    benchRows.push([
      run.model + " · " + run.effort,
      run.harness,
      run.fraction * 100,
      run.source,
    ]);
  }
  // Catalog eligibility is independent of whether an allowance can be priced.
  // Retain current included-usage records with unknown caps; chart estimates
  // still require positive, compatible model/effort-specific evidence.
  const includedNames = new Set(
    capacity
      .filter(
        (row) =>
          !row.metered &&
          !row.historicalSnapshot &&
          !row.inactiveAsOf &&
          ["published", "observed", "modeled", "unknown"].includes(
            row.category,
          ) &&
          row.method?.trim() &&
          row.model?.trim(),
      )
      .map((row) => row.plan),
  );
  const publishedCatalog = catalog.filter(
    (plan): plan is typeof plan & { price: number } =>
      !plan.metered &&
      plan.price != null &&
      Number.isFinite(plan.price) &&
      plan.price > 0 &&
      includedNames.has(plan.name),
  );
  const publishedNames = new Set(publishedCatalog.map((plan) => plan.name));
  const publishedCapacity = capacity.filter(
    (row) => !row.metered && publishedNames.has(row.plan),
  );
  const publishedIds = new Set(publishedCapacity.map((row) => row.id));
  const cloud = agents.flatMap((r) => {
    source(r.terms, r.title);
    source(r.docs, r.title);
    if (r.about) source(r.about, r.title);
    if (r.checked)
      requireData(
        /^\d{4}-\d{2}-\d{2}$/.test(r.checked) && r.checked <= index.updated,
        r.title + ": invalid source check date",
      );
    const names = r.plans
      .map((name) => planFor(name).name)
      .filter((name) => publishedNames.has(name));
    return names.length
      ? [
          [
            r.title,
            names.join(", "),
            r.host,
            r.workflow,
            r.billing,
            r.terms,
            r.docs,
            r.about ?? "",
          ] satisfies [
            string,
            string,
            string,
            string,
            string,
            string,
            string,
            string,
          ],
        ]
      : [];
  });
  const publishedCredits = credits.flatMap((row) => {
    source(row.source, row.plan);
    const plan = planFor(row.plan);
    return publishedNames.has(plan.name)
      ? [{ ...row, plan: plan.name, price: plan.price }]
      : [];
  });
  const comparisons = Object.fromEntries(
    Object.entries(index.comparisons).map(([key, names]) => [
      key,
      names
        .map((name) => planFor(name).name)
        .filter((name) => publishedNames.has(name)),
    ]),
  );
  const presets = Object.fromEntries(
    Object.entries(index.presets).map(([key, ids]) => [
      key,
      ids.filter((id) => publishedIds.has(id)),
    ]),
  );
  return {
    updated: index.updated,
    allowanceReviewPolicy,
    planAliases: index.planAliases,
    comparisons: {
      ...comparisons,
      starter: comparisons.starter,
      midrange: comparisons.midrange,
      premium: comparisons.premium,
    },
    capacity: publishedCapacity,
    sharedPoolProjections: sharedPoolProjections.filter((row) =>
      publishedNames.has(row.plan),
    ),
    catalog: publishedCatalog,
    planInclusions: Object.fromEntries(
      Object.entries(planInclusions).filter(([name]) =>
        publishedNames.has(name),
      ),
    ),
    models,
    openRouterSlugs: index.openRouterSlugs,
    credits: publishedCredits,
    cloud,
    sources,
    methodology,
    changes: changes.map((note) =>
      note.plan && !publishedNames.has(note.plan)
        ? { ...note, plan: undefined }
        : note,
    ),
    subscriptionProjections: subscriptionProjections.filter((row) =>
      publishedNames.has(row.plan),
    ),
    benchRows: benchRows.sort((a, b) => b[2] - a[2]),
    benchmarkCosts,
    codingAgentIndex,
    terminalTrials,
    aaTerminalRuns,
    ramp,
    deepswe,
    intelligence51,
    benchmarkFeed,
    benchmarkBlends,
    openWeights,
    presets,
  };
}

if (import.meta.main) {
  await loadIndex();
  console.log("Data validated.");
}
