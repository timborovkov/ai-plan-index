type IndexData = Awaited<
  ReturnType<typeof import("../scripts/data.ts").loadIndex>
>;
type Plan = import("../scripts/data-types.ts").Plan;
type PublishedPlan = IndexData["catalog"][number];
type CapacityRow = IndexData["capacity"][number];
type SubscriptionProjection = IndexData["subscriptionProjections"][number];
type BenchmarkCost = import("../scripts/data-types.ts").BenchmarkCost;
type TerminalRun = import("../scripts/data-types.ts").TerminalRun;
type RepositoryRun = import("../scripts/data-types.ts").RepositoryRun;
type PlanFeature = import("../scripts/data-types.ts").PlanFeature;
type ModelRate = import("../scripts/data-types.ts").ModelRate;
type CodingAgentRun = import("../scripts/data-types.ts").CodingAgentRun;
type ValueRange = [low: number, high: number];
type Sort<Key> = [key: Key, direction: number];
declare const providerMarks: Record<string, string>;
// Section titles and descriptions from routes.json, keyed by section.
declare const routeTitles: Record<string, [string, string]>;
declare function loadIndexData(): IndexData;
type ComparableAllowance = Partial<CapacityRow> & {
  workloadModel: string;
  listing?: string;
  reading?: string;
  mixedUsage?: import("../scripts/data-types.ts").MixedUsage;
  projectionBasis?:
    | "effort-transfer"
    | "subscription-value-ratio"
    | "shared-pool";
  anchorId?: string;
  anchorModel?: string;
  poolId?: string;
  poolSource?: string;
  poolAssumption?: string;
  transferEffort?: string | null;
  transferBasis?: string;
  apiValueRatio?: number;
  crossCheck?: import("../scripts/data-types.ts").CrossCheck;
  sample?: string;
  period?: string;
  checked?: string;
  tokenMix?: string;
  limitations?: string;
  terms?: string;
};
type ScoreChoice = { model?: string; effort?: string };
type ScoreResult = {
  score?: number | null;
  source?: string | null;
  context?: string;
  cost?: number | null;
  components?: CodingAgentRun["components"];
  precision?: string;
};
type PointIdentity = {
  plan: { name?: string };
  model?: string;
  effort?: string;
};
type PointRange = { low: number; high: number; score: number };
type FrontierResult<T extends PointRange> = {
  state: "unavailable" | "uncompared" | "outperformed" | "uncertain" | "strong";
  alternatives: T[];
};
type ScorePoint = ScoreResult &
  PointRange & {
    plan: PublishedPlan;
    model: string;
    effort: string;
    metric: string;
    row: ComparableAllowance;
    xEffort: string;
    apiTaskCost?: number | null;
    usedAllowance: ValueRange | null;
    valueSource?: string | null;
    scoreText: string;
    amountText: string;
    valueEffort: string;
    turnCost: string;
    tierNote?: string | null;
    frontier?: FrontierResult<ScorePoint>;
    x?: number;
    y?: number;
  };
type UnavailableScore = ScoreResult & {
  plan: PublishedPlan;
  row?: ComparableAllowance;
  model?: string;
  effort?: string;
  scoreText: string;
  metric: string;
  apiCost?: number | null;
  workload: string;
  scoreFact: string;
  gapLabels: string[];
  valueFact: string;
  amounts: ValueRange | null;
  turnCost: string | null;
};
type ScoreScenario = ReturnType<typeof budgetScenario>;

// The build resolves this module path relative to each generated page.
declare module "__APP_MODULE_URL__" {}
