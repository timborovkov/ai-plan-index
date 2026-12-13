import type {
  AllowanceRecord,
  Plan,
  SharedAllowanceRule,
} from "./data-types.ts";
import type { auditAllowance } from "./allowance-audit.ts";

type ReviewedAnchor = Omit<AllowanceRecord, "price"> & {
  price?: number | null;
  inactiveAsOf: boolean;
  evidence: ReturnType<typeof auditAllowance>;
};

// Shared-pool membership does not establish identical quota debits. These
// opt-out projections retain the measured anchor and the separate assumption.
export function sharedAllowanceProjections<Row extends ReviewedAnchor>(
  rules: SharedAllowanceRule[],
  capacity: Row[],
  catalog: Plan[],
  asOf: string,
) {
  const seen = new Set<string>();
  function require(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error("shared-allowances: " + message);
  }
  return rules.flatMap((rule) => {
    const plan = catalog.find((p) => p.name === rule.plan);
    const anchor = capacity.find((r) => r.id === rule.anchorId);
    require(plan &&
      anchor &&
      anchor.plan === rule.plan &&
      anchor.workloadModel === rule.anchorModel, "invalid same-plan anchor " +
      rule.id);
    require(!anchor.historicalSnapshot &&
      !anchor.inactiveAsOf &&
      !anchor.alternativeTo &&
      !("projectionBasis" in anchor) &&
      anchor.taskCostComparable !== false &&
      anchor.low != null &&
      anchor.low > 0 &&
      anchor.high != null &&
      Number.isFinite(anchor.high) &&
      anchor.high >= anchor.low, "unusable anchor " + rule.id);
    require(/^\d{4}-\d{2}-\d{2}$/.test(rule.checked) &&
      new Date(rule.checked).toISOString().slice(0, 10) === rule.checked &&
      rule.checked <= asOf &&
      rule.assumption, "missing provenance " + rule.id);
    for (const url of [rule.poolSource, rule.methodSource])
      require(URL.canParse(url) &&
        new URL(url).protocol === "https:", "invalid source " + rule.id);
    require(plan.modelAccess?.included.includes(rule.anchorModel) &&
      rule.models?.length, "missing pool models " + rule.id);
    const access = plan.modelAccess;
    require(access, "missing model access " + rule.id);
    return rule.models.map((model) => {
      const id = "shared:" + rule.anchorId + ":" + model;
      require(!seen.has(id) &&
        model !== rule.anchorModel &&
        access.included.includes(model) &&
        !access.unavailable?.includes(model) &&
        !access.extraUsage?.includes(model), "invalid target " + model);
      seen.add(id);
      return {
        ...anchor,
        id,
        model,
        workloadModel: model,
        category: "modeled",
        projectionBasis: "shared-pool" as const,
        poolId: rule.id,
        anchorId: anchor.id,
        anchorModel: rule.anchorModel,
        poolSource: rule.poolSource,
        checked: rule.checked,
        methodSource: rule.methodSource,
        // Keep the anchor's method and basis so calculation details still show
        // how that allowance was derived (sample vs modeled estimate).
        poolAssumption: rule.assumption,
        fixedAllowance: false,
        sampleEffort: null,
        sampleEfforts: undefined,
        scenarioEffort: null,
        tierNote: null,
        evidence: {
          ...anchor.evidence,
          eligible: false,
          notes: [...anchor.evidence.notes, rule.assumption],
          blockers: [
            ...anchor.evidence.blockers,
            "Allowance transferred across models",
          ],
        },
      };
    });
  });
}
