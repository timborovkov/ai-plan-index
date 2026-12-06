import { readFile, writeFile, mkdir } from "node:fs/promises";
import { loadIndex } from "./data.ts";
import { auditAllowance, allowanceReviewPolicy } from "./allowance-audit.ts";
import type { AllowanceRecord, AllowanceReview } from "./data-types.ts";
const read = async <T>(name: string): Promise<T> =>
  JSON.parse(
    await readFile(
      new URL("../data/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );
const data = await loadIndex(),
  ledger = await read<AllowanceRecord[]>("allowances"),
  reviews = new Map(
    (await read<AllowanceReview[]>("allowance-reviews")).map((r) => [r.id, r]),
  );
const rows = ledger.map((row) => ({
  id: row.id,
  plan: row.plan,
  model: row.workloadModel,
  category: row.category,
  nominal: [row.low, row.high],
  evidence: auditAllowance(row, reviews.get(row.id), data.updated),
}));
const report = {
  asOf: data.updated,
  policy: allowanceReviewPolicy,
  ledgerRows: rows.length,
  reviewed: rows.filter((r) => r.evidence.reviewedOn).length,
  recommendationEligible: rows.filter((r) => r.evidence.eligible).length,
  blockers: Object.fromEntries(
    [...new Set(rows.flatMap((r) => r.evidence.blockers))].map((reason) => [
      reason,
      rows.filter((r) => r.evidence.blockers.includes(reason)).length,
    ]),
  ),
  rows,
  projections: data.subscriptionProjections.map((r) => ({
    plan: r.plan,
    model: r.model,
    ratio: r.apiValueRatio,
    evidence: r.evidence,
  })),
};
await mkdir(new URL("../outputs/", import.meta.url), { recursive: true });
await writeFile(
  new URL("../outputs/allowance-audit.json", import.meta.url),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify(
    {
      asOf: report.asOf,
      ledgerRows: report.ledgerRows,
      reviewed: report.reviewed,
      recommendationEligible: report.recommendationEligible,
      blockers: report.blockers,
    },
    null,
    2,
  ),
);
