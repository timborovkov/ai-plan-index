import { sharedAllowanceProjections } from "./shared-allowances.ts";
import type { ModelRun, SourceIndex } from "./data-types.ts";
import { readFile } from "node:fs/promises";
import {
  applyAllowanceReview,
  allowanceReviewPolicy,
} from "./allowance-audit.ts";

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
  subscriptionEstimates: "subscription-estimates",
  sharedAllowances: "shared-allowances",
  benchmarkCosts: "benchmarks/coding",
  codingAgentIndex: "benchmarks/coding-agent-index",
  leaderboard: "benchmarks/terminal-leaderboard",
  aaTerminalRuns: "benchmarks/terminal-model-cards",
  additionalRuns: "benchmarks/terminal-additional",
  ramp: "benchmarks/ramp",
  deepswe: "benchmarks/deepswe",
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
    benchmarkCosts,
    codingAgentIndex,
    subscriptionEstimates,
    sharedAllowances,
    leaderboard,
    aaTerminalRuns,
    additionalRuns,
    ramp,
    deepswe,
  } = Object.fromEntries(entries) as SourceIndex;
  requireData(
    /^\d{4}-\d{2}-\d{2}$/.test(index.updated) &&
      new Date(index.updated).toISOString().slice(0, 10) === index.updated,
    "Invalid snapshot date",
  );
  unique(catalog, (r) => r.name, "plans");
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
    if (estimate.mixedUsage) {
      const mix = estimate.mixedUsage;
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
      const allowance = entry.monthlyFee * entry.apiValueRatio;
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
          low: allowance,
          high: allowance,
          basis: estimate.basis || "Priors · " + estimate.period,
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
      subscriptionEstimates
        .filter((estimate) => estimate.provisional)
        .reduce((count, estimate) => count + estimate.plans.length, 0),
    "provisional subscription estimates must keep the flag on every plan projection",
  );
  requireData(
    subscriptionProjections.filter((row) => row.historicalSnapshot).length ===
      subscriptionEstimates
        .filter((estimate) => estimate.historicalSnapshot)
        .reduce((count, estimate) => count + estimate.plans.length, 0),
    "historical subscription estimates must keep the flag on every plan projection",
  );
  const supersededModels = [
    "GPT-6 Astra",
    "GPT-6.2 Astra",
    "GPT-5.6 Sol",
    "GPT-6 Sol",
    "GPT-6.1 Sol",
    "GPT-5.6 Terra",
    "GPT-5.6 Luna",
    "Claude Opus 4.8",
    "Claude Opus 5",
    "Opus 4.8",
    "Opus 5",
    "Claude Sonnet 4.6",
    "Claude Sonnet 5",
    "Sonnet 5",
    "Claude Fable 5",
    "Claude Fable 5.1",
    "Fable 5",
    "Fable 5.1",
    "Grok 4.5",
    "Grok 4.6",
    "GLM-5.2",
    "GLM-5.3",
    "MiniMax M3",
    "Gemini 3.5 Flash",
    "Gemini 3.6 Flash",
    "Gemini 3.7 Flash",
    "Gemini 3.1 Pro Preview",
    "DeepSeek V4 Flash",
    "Muse Spark 1.1",
    "Muse Spark 1.2",
    "Qwen 3.8 Max",
    "Qwen3.8 Max",
    "Qwen3.8-Max-0902",
    "Hy4 Preview",
    "Inkling Small",
  ];
  const currentLineModels = [
    "GPT-6.3 Astra",
    "GPT-6.2 Sol",
    "GPT-6.1 Terra",
    "GPT-6 Luna",
    "Claude Opus 5.5",
    "Opus 5.5",
    "Claude Sonnet 5.5",
    "Sonnet 5.5",
    "Claude Haiku 5.5",
    "Haiku 5.5",
    "Claude Fable 5.2",
    "Fable 5.2",
    "Grok 4.7",
    "GLM 5.4",
    "GLM-5.4",
    "GLM-5.3 Flash",
    "GLM-5.3-Flash",
    "MiniMax M4",
    "MiniMax M3.1 Flash",
    "Gemini 3.8 Flash",
    "Gemini 3.1 Pro",
    "Gemini 4 Neon",
    "Gemini 4 Hydrogen",
    "Gemini 4 Carbon",
    "Gemini 4 Argon",
    "Kimi K3",
    "Kimi K3.1 Pro",
    "DeepSeek V4.1 Flash 1017",
    "Muse Spark 1.3",
    "Qwen4 Max",
    "Qwen4-Max",
    "Hy4",
    "Inkling Small 2",
  ];
  for (const [label, rows] of [
    ["coding", benchmarkCosts],
    ["coding-agent-index", codingAgentIndex],
    ["terminal-model-cards", aaTerminalRuns],
    ["ramp", ramp],
    ["deepswe", deepswe],
    ["terminal-leaderboard", leaderboard],
    ["subscription-estimates", subscriptionEstimates],
  ] as const) {
    for (const model of supersededModels) {
      const hits = rows.filter((row) => row.model === model);
      if (!hits.length) continue;
      requireData(
        hits.every((row) => row.historicalSnapshot),
        label + ": " + model + " rows must be historical snapshots",
      );
    }
    requireData(
      !rows.some(
        (row) =>
          currentLineModels.includes(row.model) && row.historicalSnapshot,
      ),
      label + ": current model lines must remain current snapshots",
    );
  }
  for (const row of capacity) {
    if (!supersededModels.includes(row.model)) continue;
    if (row.id === "zed-pro" || row.plan === "Zed Pro") continue;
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
  for (const note of methodology)
    for (const ref of note.links)
      source(ref.url || sources[ref.source ?? ""], note.title);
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
    presets,
  };
}

if (import.meta.main) {
  await loadIndex();
  console.log("Data validated.");
}
