import type { AllowanceRecord, AllowanceReview } from "./data-types.ts";

// Editorial freshness thresholds, not statistical claims about validity.
export const allowanceReviewPolicy = { reviewDays: 30, sampleDays: 60 };
const days = (date: string | null | undefined, asOf: string) =>
  date ? Math.floor((Date.parse(asOf) - Date.parse(date)) / 86400000) : null;
type AuditRow = Partial<Omit<AllowanceRecord, "price">>;
type Review = Partial<AllowanceReview> | null | undefined;
export function allowanceActiveOn(
  row: Pick<AuditRow, "validFrom" | "validThrough">,
  asOf: string,
) {
  return (
    (!row.validFrom || row.validFrom <= asOf) &&
    (!row.validThrough || asOf <= row.validThrough)
  );
}
export function auditAllowance(row: AuditRow, review: Review, asOf: string) {
  const blockers = [],
    notes = [...(review?.issues || [])];
  const sampleAge = days(review?.sampledOn, asOf),
    reviewAge = days(review?.reviewedOn, asOf);
  if (!review) blockers.push("Evidence not reviewed");
  else if (review.status !== "documented")
    blockers.push("Limited allowance evidence");
  if (
    !review?.reviewedOn ||
    (reviewAge ?? 0) > allowanceReviewPolicy.reviewDays
  )
    blockers.push("Source review due");
  if (!row.fixedAllowance && !review?.sampledOn)
    blockers.push("Sample date unknown");
  if (!row.fixedAllowance && !review?.samplePlan)
    blockers.push("Sample plan undocumented");
  if ((sampleAge ?? 0) > allowanceReviewPolicy.sampleDays)
    blockers.push("Older quota sample · recheck needed");
  if (
    (days(review?.sourceDataOn, asOf) ?? 0) > allowanceReviewPolicy.sampleDays
  )
    blockers.push("Older source record · recheck needed");
  if (!row.fixedAllowance && !review?.tokenMix)
    blockers.push("Token mix undocumented");
  if (!row.fixedAllowance && !row.sampleEffort)
    blockers.push(
      row.sampleEfforts?.length
        ? "Mixed reasoning quota sample"
        : "Sample effort unreported",
    );
  if (!((row.low ?? 0) > 0) || !Number.isFinite(row.high))
    blockers.push("Allowance unquantified");
  if (row.taskCostComparable === false)
    blockers.push("Incompatible API rate basis");
  if (row.historicalSnapshot && row.id !== "sol")
    blockers.push("Historical allowance");
  if (!allowanceActiveOn(row, asOf)) blockers.push("Outside allowance dates");
  if (review?.samplePlan && review.samplePlan !== row.plan)
    blockers.push("Allowance scaled from another plan");
  if (
    !row.fixedAllowance &&
    row.low === row.high &&
    !review?.uncertaintyFraction
  )
    blockers.push("Uncertainty unquantified");
  return {
    reviewedOn: review?.reviewedOn || null,
    sampledOn: review?.sampledOn || null,
    sourceDataOn: review?.sourceDataOn || null,
    samplePlan: review?.samplePlan || null,
    source: review?.source || row.source,
    tokenMix: review?.tokenMix || null,
    monthlyBasis: review?.monthlyBasis || row.method,
    uncertaintyFraction: review?.uncertaintyFraction || null,
    sampleAge,
    notes,
    blockers: [...new Set(blockers)],
    eligible: blockers.length === 0,
  };
}

export function applyAllowanceReview<Row extends AuditRow>(
  row: Row,
  review: Review,
  asOf: string,
): Row & {
  inactiveAsOf: boolean;
  nominalAllowance?: [number, number];
  evidence: ReturnType<typeof auditAllowance>;
} {
  const inactiveAsOf = !allowanceActiveOn(row, asOf);
  const evidence = auditAllowance(row, review, asOf);
  // Keep source values in the ledger. Expand runtime scenarios only by a
  // source-reported error bound; never invent ranges for unquantified estimates.
  if (
    review?.uncertaintyFraction &&
    row.low != null &&
    row.high != null &&
    Number.isFinite(row.low) &&
    Number.isFinite(row.high)
  ) {
    return {
      ...row,
      inactiveAsOf,
      nominalAllowance: [row.low, row.high],
      low: row.low * (1 - review.uncertaintyFraction),
      high: row.high * (1 + review.uncertaintyFraction),
      evidence,
    };
  }
  return { ...row, inactiveAsOf, evidence };
}
