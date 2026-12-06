// Editorial freshness thresholds, not statistical claims about validity.
export const allowanceReviewPolicy = {reviewDays:30,sampleDays:60};
const days=(date,asOf)=>date?Math.floor((Date.parse(asOf)-Date.parse(date))/86400000):null;
export function allowanceActiveOn(row, asOf) {
  return (!row.validFrom || row.validFrom <= asOf) && (!row.validThrough || asOf <= row.validThrough);
}
export function auditAllowance(row, review, asOf) {
  const blockers=[], notes=[...(review?.issues||[])];
  const sampleAge=days(review?.sampledOn,asOf), reviewAge=days(review?.reviewedOn,asOf);
  if(!review) blockers.push('Evidence not reviewed');
  else if(review.status!=='documented') blockers.push('Limited allowance evidence');
  if(!review?.reviewedOn||reviewAge>allowanceReviewPolicy.reviewDays) blockers.push('Source review due');
  if(!row.fixedAllowance && !review?.sampledOn) blockers.push('Sample date unknown');
  if(!row.fixedAllowance && !review?.samplePlan) blockers.push('Sample plan undocumented');
  if(sampleAge>allowanceReviewPolicy.sampleDays) blockers.push('Older quota sample · recheck needed');
  if(days(review?.sourceDataOn,asOf)>allowanceReviewPolicy.sampleDays) blockers.push('Older source record · recheck needed');
  if(!row.fixedAllowance&&!review?.tokenMix) blockers.push('Token mix undocumented');
  if(!row.fixedAllowance&&!row.sampleEffort) blockers.push(row.sampleEfforts?.length?'Mixed reasoning quota sample':'Sample effort unreported');
  if(!(row.low>0)||!Number.isFinite(row.high)) blockers.push('Allowance unquantified');
  if(row.taskCostComparable===false) blockers.push('Incompatible API rate basis');
  if(row.historicalSnapshot&&row.id!=='sol') blockers.push('Historical allowance');
  if(!allowanceActiveOn(row,asOf)) blockers.push('Outside allowance dates');
  if(review?.samplePlan&&review.samplePlan!==row.plan) blockers.push('Allowance scaled from another plan');
  if(!row.fixedAllowance&&row.low===row.high&&!review?.uncertaintyFraction) blockers.push('Uncertainty unquantified');
  return {reviewedOn:review?.reviewedOn||null,sampledOn:review?.sampledOn||null,sourceDataOn:review?.sourceDataOn||null,samplePlan:review?.samplePlan||null,
    source:review?.source||row.source,tokenMix:review?.tokenMix||null,monthlyBasis:review?.monthlyBasis||row.method,
    uncertaintyFraction:review?.uncertaintyFraction||null,sampleAge,notes,blockers:[...new Set(blockers)],eligible:blockers.length===0};
}

export function applyAllowanceReview(row, review, asOf) {
  row={...row,inactiveAsOf:!allowanceActiveOn(row,asOf)};
  const evidence=auditAllowance(row,review,asOf);
  // Keep source values in the ledger. Expand runtime scenarios only by a
  // source-reported error bound; never invent ranges for unquantified estimates.
  if(review?.uncertaintyFraction&&Number.isFinite(row.low)&&Number.isFinite(row.high)) {
    return {...row,nominalAllowance:[row.low,row.high],low:row.low*(1-review.uncertaintyFraction),high:row.high*(1+review.uncertaintyFraction),evidence};
  }
  return {...row,evidence};
}
