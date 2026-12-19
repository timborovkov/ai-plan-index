export const planCategories = [
  "AI company subscriptions",
  "Coding tools",
  "Model subscriptions",
  "Pay-per-token APIs",
] as const;
export type PlanCategory = (typeof planCategories)[number];

export interface Plan {
  name: string;
  cat: PlanCategory;
  /** The provider's own personal agent bot included in the plan, if any. */
  personalAgent?: string;
  price: number | null;
  src: string;
  currency?: string;
  credit?: number | null;
  cloud: string;
  cloudNote?: string;
  dictation: string;
  models: string;
  usage: string;
  extras: string;
  feature?: string | null;
  checkout?: string;
  metered?: boolean;
  billingUnit?: string;
  audience?: string;
  auditNote?: string;
  modelAccess?: {
    source: string;
    checked: string;
    note: string;
    included: string[];
    extraUsage?: string[];
    unavailable?: string[];
  };
}

export interface AllowanceRecord {
  id: string;
  plan: string;
  model: string;
  provider: string;
  price?: number;
  low: number | null;
  high: number | null;
  reset?: number;
  resets?: number;
  cacheShare?: number;
  basis: string;
  method: string;
  source: string;
  methodSource?: string | null;
  resetSource?: string;
  category: string;
  historicalSnapshot?: boolean;
  metered: boolean;
  workloadModel: string;
  sampleEffort: string | null;
  sampleEfforts?: string[];
  alternativeTo?: string;
  validFrom?: string;
  validThrough?: string;
  fixedAllowance: boolean;
  scenarioEffort: string | null;
  billingUnit?: string;
  planSource?: string;
  valueEffortDescription?: string;
  taskCostComparable?: boolean;
  turnProjectionBasis?: string;
  tierNote?: string | null;
  cloud?: string;
  display?: string;
  units?: number;
  modelSource?: string;
  provisional?: boolean;
  // The provider's own estimate of requests the allowance covers on this model.
  publishedRequests?: {
    fiveHour: number;
    monthly: number;
    source: string;
    checked: string;
  };
}

export interface ModelRun {
  model: string;
  effort: string;
  historicalSnapshot?: boolean;
}

export interface BenchmarkCost extends ModelRun {
  turnCost?: number | null;
  turnSource?: string | null;
  fcTask?: number | null;
  pass?: number | null;
  fcSource?: string | null;
  aaTask?: number | null;
  aaSource?: string | null;
  sampleNote?: string;
  aaScore?: number | null;
  turnObservedAt?: string;
  turnSample?: Record<string, unknown>;
  provisional?: boolean;
  basis?: string;
}

export interface CodingAgentRun extends ModelRun {
  harness: string;
  settings: string;
  score: number;
  components: { frontier: number; terminal: number; atlas: number };
  costPerTask: number | null;
  source: string;
  checked: string;
  precision: string;
}

export interface TerminalRun extends ModelRun {
  fraction: number;
  harness: string;
  source: string;
  costPerTrial: number | null;
  solved?: number;
  trials?: number;
  cost?: number;
}

export interface RepositoryRun extends ModelRun {
  harness?: string;
  passed?: number;
  attempts?: number;
  costPerAttempt: number | null;
  publisher?: string;
  source?: string;
  reportedPercent?: number;
  samples?: number;
}

export interface IntelligenceRun extends ModelRun {
  score: number;
  costPerTask: number | null;
  costPrecision?: "cents";
  source: string;
  configuration: string;
}

// Benchmarks imported from the MyPriors snapshot (scripts/import-benchmarks.ts).
export interface FeedBenchmark {
  id: string;
  name: string;
  family: "index" | "work" | "gdpx" | "domain" | "agentic" | "reasoning";
  unit: "percent" | "elo" | "score";
  source: string;
  measures: string;
}
export interface FeedResult extends ModelRun {
  benchmark: string;
  score: number;
  cost: number | null;
  source: string;
  observedAt: string;
  note?: string;
}
export interface BenchmarkFeed {
  snapshot: { source: string; date: string; sha256: string };
  benchmarks: FeedBenchmark[];
  results: FeedResult[];
}
// This index's own blends of several benchmarks. Components name feed
// benchmark IDs or the indexed benchmarks (frontier, terminal, atlas, ramp,
// deepswe, codingIndex, intelligence, intelligence51).
export interface BenchmarkBlend {
  id: string;
  name: string;
  question: string;
  components: string[];
  minimum: number;
}

export interface PlanFeature {
  label: string;
  detail: string;
  sources: [label: string, url: string][];
  summary?: string;
  monthlyNote?: string;
}

export interface ModelRate {
  id: string;
  name: string;
  effort: string;
  provider: string;
  routeLabel?: string;
  input: number | null;
  cache: number | null;
  output: number | null;
  rateSource: string;
  ratesNote: string;
  aa?: number | null;
  aaSource?: string | null;
  arena?: number | null;
  arenaSource?: string | null;
  routeKind: string;
  routerSlug: string | null;
  provisional?: boolean;
  basis?: string;
}

// One dated line for the "recent changes" strip. Newest first in the file.
export interface ChangeNote {
  date: string;
  subject: string;
  change: string;
  // A catalog plan the line is about; the strip links to it.
  plan?: string;
}

export interface MethodNote {
  title: string;
  text: string;
  links: ({ label: string } & (
    | { source: string; url?: never }
    | { url: string; source?: never }
  ))[];
}

// A second, independent reading of the same plan's monthly usage at API
// prices. The projection then spans both readings instead of trusting one.
export interface CrossCheck {
  monthlyValue: number;
  source: string;
  publisher: string;
  // The date the publisher last confirmed the limit, or null if it gives none.
  confirmed: string | null;
  basis: "measured" | "derived";
  note: string;
}
export interface MixedUsage {
  label: string;
  note: string;
  weeksPerMonth: number;
  components: { model: string; quotaShare: number; weeklyApiValue: number }[];
}
export interface AllowanceReview {
  id: string;
  reviewedOn: string;
  sampledOn?: string | null;
  samplePlan?: string | null;
  status: "documented" | "limited" | "needs-review";
  source: string;
  sourceDataOn?: string;
  monthlyBasis: string;
  tokenMix?: string | null;
  issues: string[];
  uncertaintyFraction?: number | null;
}

export interface SharedAllowanceRule {
  id: string;
  plan: string;
  anchorId: string;
  anchorModel: string;
  models: string[];
  checked: string;
  poolSource: string;
  methodSource: string;
  assumption: string;
}

export interface OpenWeightRecord {
  model: string;
  openWeights: boolean;
  license: string;
  source: string;
}
export interface SourceIndex {
  openWeights: { checked: string; models: OpenWeightRecord[] };
  index: {
    updated: string;
    planAliases: Record<string, string>;
    openRouterSlugs: Record<string, string>;
    presets: Record<string, string[]>;
    comparisons: Record<string, string[]> & {
      starter: string[];
      midrange: string[];
      premium: string[];
    };
  };
  catalog: Plan[];
  planInclusions: Record<string, Record<string, PlanFeature>>;
  allowances: AllowanceRecord[];
  sharedAllowances: SharedAllowanceRule[];
  allowanceReviews: AllowanceReview[];
  models: ModelRate[];
  credits: {
    plan: string;
    value: number;
    kind: string;
    method: string;
    source: string;
    display?: string;
    units?: number;
    unitRate?: number;
    methodSource?: string;
  }[];
  agents: {
    title: string;
    plans: string[];
    host: string;
    workflow: string;
    billing: string;
    terms: string;
    docs: string;
    about?: string;
    checked?: string;
  }[];
  sources: Record<string, string>;
  methodology: MethodNote[];
  changes: ChangeNote[];
  subscriptionEstimates: {
    model: string;
    source: string;
    terms: string;
    checked: string;
    period: string;
    sample: string;
    tokenMix: string;
    limitations: string;
    reading?: string;
    mixedUsage?: MixedUsage;
    provisional?: boolean;
    basis?: string;
    historicalSnapshot?: boolean;
    // A plan entry may carry its own provenance when it is scaled from
    // another tier instead of measured; it must then be provisional.
    plans: {
      plan: string;
      monthlyFee: number;
      apiValueRatio: number;
      provisional?: boolean;
      basis?: string;
      sample?: string;
      limitations?: string;
      mixedUsage?: MixedUsage;
      crossCheck?: CrossCheck;
    }[];
  }[];
  benchmarkCosts: BenchmarkCost[];
  codingAgentIndex: CodingAgentRun[];
  leaderboard: (ModelRun & {
    harness: string;
    solved: number;
    trials: number;
    cost: number;
    displayModel?: string;
    displayHarness?: string;
  })[];
  aaTerminalRuns: TerminalRun[];
  additionalRuns: {
    model: string;
    harness: string;
    score: number;
    source: string;
  }[];
  ramp: RepositoryRun[];
  deepswe: RepositoryRun[];
  intelligence51: IntelligenceRun[];
  benchmarkFeed: BenchmarkFeed;
  benchmarkBlends: BenchmarkBlend[];
}
