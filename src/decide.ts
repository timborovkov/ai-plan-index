// Budget-first answer: what a monthly budget buys, ranked from the same
// allowance, score and cost evidence as the comparison chart.
type DecideOption = {
  plan: PublishedPlan;
  model: string;
  effort: string;
  score: number;
  source?: string | null;
  apiCost: number | null;
  value: ValueRange | null;
  unit: ValueRange | null;
  tasks: ValueRange | null;
  multiple: ValueRange | null;
  row?: ComparableAllowance;
  open: boolean | null;
};
type DecideApiRun = {
  model: string;
  effort: string;
  score: number;
  cost: number;
  source?: string | null;
};

const decideWeights = new Map(
  data.openWeights.models.map((row) => [frontierKey(row.model, ""), row]),
);
let decideExpanded = "";

function decideOpenWeight(model: string | undefined) {
  const record = decideWeights.get(frontierKey(model, ""));
  return record ? record.openWeights : null;
}
function decideBudgetValue() {
  const value = Number($("decideBudget").value);
  return finite(value) && value > 0 ? value : 200;
}
// "Overall" blends three benchmarks so a visitor does not have to choose one.
// Each score is taken as a share of the best indexed score on that benchmark
// and the shares are averaged; a configuration needs at least two of them.
const decideOverallParts = ["frontier", "terminal", "intelligence"];
const decideOverallMinimum = 2;
const decideEvaluationNames: Record<string, string> = {
  overall: "overall",
  frontier: "FrontierCode",
  codingIndex: "AA Coding Agent Index",
  terminal: "Terminal-Bench",
  intelligence: "AA Intelligence Index",
};
function decideScoreSuffix(evaluation: string) {
  return ["overall", "codingIndex", "intelligence"].includes(evaluation)
    ? ""
    : "%";
}
function decideScoreText(score: number, evaluation: string) {
  return (
    score.toFixed(
      ["overall", "codingIndex", "atlas"].includes(evaluation) ? 0 : 1,
    ) + decideScoreSuffix(evaluation)
  );
}
function decideScoreLabel(evaluation: string) {
  return evaluation === "overall" ? "Overall score" : "Coding score";
}
const decideGeoMean = (values: number[]) =>
  Math.exp(values.reduce((sum, n) => sum + Math.log(n), 0) / values.length);
const decideRunKey = (o: { model: string; effort: string }) =>
  o.model + "|" + o.effort;
function decideCount(n: number) {
  if (n < 10) return n.toFixed(1).replace(/\.0$/, "");
  if (n < 1000) return String(Math.round(n));
  return estimateCount.format(n);
}
function decideCountRange(pair: ValueRange | null) {
  if (!pair) return "—";
  const [low, high] = pair.map(decideCount);
  return low === high ? low : low + "–" + high;
}
function decideMoneyRange(pair: ValueRange | null) {
  if (!pair) return "—";
  const [low, high] = pair.map((n) => "$" + decideCount(n));
  return low === high ? low : low + "–" + high;
}
function decideUnitText(pair: ValueRange | null) {
  if (!pair) return "—";
  const [low, high] = pair.map(taskCostMoney);
  return low === high ? low : low + "–" + high;
}
function decideMultipleText(pair: ValueRange | null) {
  if (!pair) return "—";
  const text = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
  const [low, high] = pair.map(text);
  return (low === high ? low : low + "–" + high) + "×";
}

// One configuration per plan: the Compare page's automatic model and effort
// when it has a score on this benchmark, otherwise the best scored alternative.
function decidePlanOptions(plan: PublishedPlan, evaluation: string) {
  const options: DecideOption[] = [];
  for (const model of comparisonModels(plan)) {
    for (const effort of modelEfforts(plan, model)) {
      const candidates = scoreCandidates(plan, { model, effort })
        .rows.map((row) => {
          const item = budgetScenario(row, effort);
          const result = plotScore(item, evaluation);
          return {
            row,
            item,
            result,
            unit: plotAmounts(item, evaluation, "subscriptionCost", plan.price),
          };
        })
        // One agent for every Terminal-Bench score, so a vendor harness cannot win the ranking.
        .filter(
          (c) =>
            finite(c.result.score) &&
            (evaluation !== "terminal" ||
              c.result.context?.toLowerCase() === "mini-swe-agent"),
        )
        .sort(
          (a, b) =>
            Number(!a.unit) - Number(!b.unit) ||
            comparisonEvidencePriority(a.row) -
              comparisonEvidencePriority(b.row),
        );
      const best = candidates[0];
      if (!best || !finite(best.result.score)) continue;
      const unit = best.unit?.every(positive) ? best.unit : null;
      options.push({
        plan,
        model,
        effort,
        score: best.result.score,
        source: best.result.source,
        apiCost: positive(best.result.cost) ? best.result.cost : null,
        value: unit ? best.item.value : null,
        unit,
        tasks: unit ? [plan.price / unit[1], plan.price / unit[0]] : null,
        multiple:
          unit && best.item.value
            ? [best.item.value[0] / plan.price, best.item.value[1] / plan.price]
            : null,
        row: best.row,
        open: decideOpenWeight(model),
      });
    }
  }
  return options;
}
// The best score on each blended benchmark, over every indexed plan.
function decideOverallBest() {
  return new Map(
    decideOverallParts.map((part) => [
      part,
      decideTop([...decideOptions(part).values()].flat()),
    ]),
  );
}
function decideOverallOptions(plan: PublishedPlan) {
  const best = decideOverallBest();
  const runs = new Map<string, { part: string; option: DecideOption }[]>();
  for (const part of decideOverallParts)
    for (const option of decideOptions(part).get(plan.name) ?? []) {
      const key = decideRunKey(option);
      runs.set(key, [...(runs.get(key) ?? []), { part, option }]);
    }
  const options: DecideOption[] = [];
  for (const entries of runs.values()) {
    const scored = entries.filter(({ part }) => (best.get(part) ?? 0) > 0);
    if (scored.length < decideOverallMinimum) continue;
    const first = scored[0].option;
    // Work is only stated when every blended benchmark has a usage estimate.
    const priced = scored.every(({ option }) => option.tasks && option.unit);
    const tasks: ValueRange | null = priced
      ? [
          decideGeoMean(scored.map(({ option }) => option.tasks?.[0] ?? 1)),
          decideGeoMean(scored.map(({ option }) => option.tasks?.[1] ?? 1)),
        ]
      : null;
    const costs = scored.map(({ option }) => option.apiCost);
    options.push({
      ...first,
      score:
        (100 *
          scored.reduce(
            (sum, { part, option }) =>
              sum + option.score / (best.get(part) ?? 1),
            0,
          )) /
        scored.length,
      source: null,
      apiCost: costs.every(positive) ? decideGeoMean(costs) : null,
      value: tasks ? first.value : null,
      unit: tasks ? [plan.price / tasks[1], plan.price / tasks[0]] : null,
      tasks,
      multiple: tasks ? first.multiple : null,
    });
  }
  return options;
}
const decideCache = new Map<string, Map<string, DecideOption[]>>();
function decideOptions(evaluation: string) {
  const key = [
    evaluation,
    share,
    $("allowEffortEstimates").checked,
    usageIncludesResets,
  ].join("|");
  let plans = decideCache.get(key);
  if (!plans) {
    plans = new Map(
      data.catalog
        .filter((plan) => plan.billingUnit !== "seat")
        .map((plan) => [
          plan.name,
          evaluation === "overall"
            ? decideOverallOptions(plan)
            : decidePlanOptions(plan, evaluation),
        ]),
    );
    decideCache.set(key, plans);
  }
  return plans;
}
// A priority is a floor on capability, relative to the best score the budget
// can buy. Above the floor, the configuration covering the most work wins.
const decidePriorities: Record<
  string,
  {
    floor: number;
    kicker: string;
    title: string;
    hint: string;
    why: string;
    plain: string;
  }
> = {
  balanced: {
    floor: 0.9,
    kicker: "Best balance",
    title: "If you want a balance",
    hint: "Near-top capability with the most work per month.",
    why: "It covers the most work per month among plans scoring at least 90% of the best score you can afford.",
    plain:
      "Stays within 10% of the best score your budget reaches, then takes whatever covers the most work.",
  },
  capable: {
    floor: 0.99,
    kicker: "Most capable",
    title: "If you want the most capable model",
    hint: "Choose this when the hardest problems matter more than volume.",
    why: "It has the highest score you can afford. Where plans tie, this one covers the most work.",
    plain:
      "Takes the highest score your budget reaches. Top models at high reasoning levels use up a plan quickly.",
  },
  volume: {
    floor: 0.8,
    kicker: "Most work",
    title: "If you want the most work done",
    hint: "Choose this for a high volume of routine tasks.",
    why: "It covers the most work per month among plans scoring at least 80% of the best score you can afford.",
    plain:
      "Accepts a model within 20% of the best score, then takes whatever covers the most work.",
  },
};
function decidePriority() {
  const value = $("decidePriority").value;
  return decidePriorities[value] ? value : "balanced";
}
function decideTop(options: DecideOption[]) {
  const priced = options.filter((o) => o.tasks);
  return Math.max(
    -1,
    ...(priced.length ? priced : options).map((o) => o.score),
  );
}
const decideWork = (o: DecideOption) => o.tasks?.[0] ?? -1;
// Cross-benchmark guard: a configuration that looks strong on the chosen
// benchmark but falls below this share of the best affordable score on another
// coding benchmark is a single-benchmark outlier, and is not named as a pick.
// A configuration without a score on the other benchmark is not penalized.
const decideGuardBenchmarks = ["frontier", "codingIndex", "terminal"];
const decideGuardFloor = 0.7;
let decideWeak = new Set<DecideOption>();
function decideGuard(
  options: DecideOption[],
  evaluation: string,
  budget: number,
) {
  const weak = new Set<DecideOption>();
  const key = (o: DecideOption) => [o.plan.name, o.model, o.effort].join("|");
  for (const other of decideGuardBenchmarks) {
    if (other === evaluation) continue;
    const pool = [...decideOptions(other).values()]
      .flat()
      .filter((o) => o.plan.price <= budget);
    const top = decideTop(pool);
    if (top <= 0) continue;
    const scores = new Map(pool.map((o) => [key(o), o.score]));
    for (const option of options) {
      const score = scores.get(key(option));
      if (score !== undefined && score < top * decideGuardFloor - 1e-9)
        weak.add(option);
    }
  }
  return weak;
}
function decideClearsFloor(
  option: DecideOption,
  top: number,
  priority: string,
) {
  return (
    Boolean(option.tasks) &&
    option.score >= top * decidePriorities[priority].floor - 1e-9
  );
}
function decideEligible(option: DecideOption, top: number, priority: string) {
  return decideClearsFloor(option, top, priority) && !decideWeak.has(option);
}
function decideBest(options: DecideOption[], top: number, priority: string) {
  let eligible = options.filter((o) => decideEligible(o, top, priority));
  // When the guard leaves nothing, the floor alone decides.
  if (!eligible.length)
    eligible = options.filter((o) => decideClearsFloor(o, top, priority));
  if (eligible.length)
    return eligible.sort(
      (a, b) =>
        decideWork(b) - decideWork(a) ||
        b.score - a.score ||
        a.plan.price - b.plan.price,
    )[0];
  const priced = options.filter((o) => o.tasks);
  return [...(priced.length ? priced : options)].sort(
    (a, b) => b.score - a.score || decideWork(b) - decideWork(a),
  )[0];
}
// The best-value run on one plan: the same rule as the pick, with the floor
// measured against the best score that plan itself offers.
function decidePlanBest(options: DecideOption[], priority: string) {
  return decideBest(options, decideTop(options), priority);
}
// A visitor's own model and level for a plan, keyed by plan name.
const decideChosen = new Map<string, string>();
function decideChosenText() {
  return [...decideChosen].map(([plan, run]) => plan + "~" + run).join(";");
}
function decideChoose(text: string) {
  decideChosen.clear();
  for (const entry of text.split(";")) {
    const cut = entry.indexOf("~");
    if (cut > 0) decideChosen.set(entry.slice(0, cut), entry.slice(cut + 1));
  }
}
function decideSingleRun(model: string, effort: string, evaluation: string) {
  const key = frontierKey(model, effort);
  const benchmark = budgetBenchmarks.get(key);
  const terminal = terminalByEffort.get(key);
  return plotScore(
    {
      model,
      effort,
      benchmark,
      terminal,
      resolved: terminal ? terminal.fraction * 100 : null,
      intelligence: benchmark?.aaScore,
    },
    evaluation,
  );
}
function decideModelRun(
  model: string,
  effort: string,
  evaluation: string,
): ScoreResult {
  if (evaluation !== "overall")
    return decideSingleRun(model, effort, evaluation);
  const best = decideOverallBest();
  const runs = decideOverallParts
    .map((part) => ({
      top: best.get(part) ?? 0,
      ...decideSingleRun(model, effort, part),
    }))
    .filter(
      (run): run is typeof run & { score: number } =>
        finite(run.score) && run.top > 0,
    );
  if (runs.length < decideOverallMinimum) return {};
  const costs = runs.map((run) => run.cost);
  return {
    score:
      (100 * runs.reduce((sum, run) => sum + run.score / run.top, 0)) /
      runs.length,
    cost: costs.every(positive) ? decideGeoMean(costs) : null,
  };
}
// Pay-per-token reference: the best-scoring measured effort of each open model.
function decideOpenApiRuns(evaluation: string) {
  const runs: DecideApiRun[] = [];
  for (const record of data.openWeights.models) {
    if (!record.openWeights) continue;
    const measured = chartEfforts
      .map((effort) => ({
        effort,
        ...decideModelRun(record.model, effort, evaluation),
      }))
      .filter(
        (run): run is typeof run & { score: number; cost: number } =>
          finite(run.score) && positive(run.cost),
      )
      .sort((a, b) => b.score - a.score || a.cost - b.cost)[0];
    if (measured)
      runs.push({
        model: record.model,
        effort: measured.effort,
        score: measured.score,
        cost: measured.cost,
        source: measured.source,
      });
  }
  return runs.sort((a, b) => b.score - a.score || a.cost - b.cost);
}

function decideRank(
  options: DecideOption[],
  sort: string,
  top: number,
  priority: string,
) {
  const near = (o: DecideOption) => decideEligible(o, top, priority);
  const by: Record<string, (a: DecideOption, b: DecideOption) => number> = {
    value: (a, b) =>
      Number(near(b)) - Number(near(a)) ||
      (near(a)
        ? decideWork(b) - decideWork(a)
        : Number(Boolean(b.tasks)) - Number(Boolean(a.tasks)) ||
          b.score - a.score ||
          decideWork(b) - decideWork(a)),
    score: (a, b) => b.score - a.score || decideWork(b) - decideWork(a),
    tasks: (a, b) => decideWork(b) - decideWork(a) || b.score - a.score,
    unit: (a, b) =>
      (a.unit?.[1] ?? Number.POSITIVE_INFINITY) -
        (b.unit?.[1] ?? Number.POSITIVE_INFINITY) || b.score - a.score,
    fee: (a, b) => a.plan.price - b.plan.price || b.score - a.score,
  };
  return [...options].sort(
    (a, b) =>
      (by[sort] || by.value)(a, b) ||
      a.plan.price - b.plan.price ||
      byAlpha(a.plan.name, b.plan.name),
  );
}
function decideTier(score: number, best: number) {
  const ratio = best > 0 ? score / best : 0;
  return ratio >= 0.94
    ? "Top tier"
    : ratio >= 0.8
      ? "Strong"
      : ratio >= 0.6
        ? "Capable"
        : "Basic";
}
function decideMeter(score: number, ceiling: number, label: string) {
  const width =
    ceiling > 0 ? Math.max(2, Math.min(100, (100 * score) / ceiling)) : 0;
  return (
    '<span class="decide-meter" role="img" aria-label="' +
    esc(label) +
    '"><i style="inline-size:' +
    width.toFixed(1) +
    '%"></i></span>'
  );
}
function decideModelLabel(option: DecideOption) {
  return esc(option.model) + " · " + esc(option.effort);
}
function decideEvidenceLabel(option: DecideOption) {
  const row = option.row;
  if (!row) return "";
  const kind =
    row.projectionBasis === "subscription-value-ratio"
      ? "Modeled from measured accounts"
      : row.projectionBasis
        ? "Estimated from a related measurement"
        : row.category === "published"
          ? "Published by the provider"
          : row.category === "observed"
            ? "Measured on a real account"
            : "Modeled estimate";
  return link(row.source, kind) || esc(kind);
}

function renderDecidePick(
  pick: DecideOption | undefined,
  budget: number,
  evaluation: string,
  ceiling: number,
  priority: string,
  balanced?: DecideOption,
) {
  const host = $("decidePick");
  if (!pick) {
    host.innerHTML =
      '<div class="shelf-label is-empty"><p class="shelf-kicker">Nothing indexed up to ' +
      esc(moneyRounded(budget)) +
      "</p><p>Raise the budget to see plans with a measured coding score.</p></div>";
    return;
  }
  const name = pick.plan.name;
  const facts =
    "<dl>" +
    "<div><dt>Model</dt><dd>" +
    decideModelLabel(pick) +
    "</dd></div>" +
    "<div><dt>" +
    decideScoreLabel(evaluation) +
    "</dt><dd>" +
    (link(pick.source, decideScoreText(pick.score, evaluation)) ||
      esc(decideScoreText(pick.score, evaluation)) +
        (evaluation === "overall" ? " of 100" : "")) +
    " <small>" +
    esc(decideTier(pick.score, ceiling)) +
    "</small>" +
    decideMeter(
      pick.score,
      ceiling,
      "Score " + decideScoreText(pick.score, evaluation),
    ) +
    "</dd></div>" +
    (pick.value
      ? "<div><dt>Usage you get</dt><dd>≈ " +
        esc(decideMoneyRange(pick.value)) +
        " at API prices <small>" +
        esc(decideMultipleText(pick.multiple)) +
        " the fee</small></dd></div>" +
        "<div><dt>Work it covers</dt><dd>≈ " +
        esc(decideCountRange(pick.tasks)) +
        " benchmark tasks a month</dd></div>"
      : "<div><dt>Usage you get</dt><dd>Not published or measured yet</dd></div>") +
    "</dl>";
  host.innerHTML =
    '<article class="shelf-label" data-plan="' +
    esc(name) +
    '">' +
    '<p class="shelf-kicker">' +
    esc(pick.tasks ? decidePriorities[priority].kicker : "Most capable") +
    " up to " +
    esc(moneyRounded(budget)) +
    " a month</p>" +
    '<div class="shelf-head"><h2>' +
    providerMark(name) +
    "<span>" +
    esc(name) +
    '</span></h2><p class="shelf-fee">' +
    esc(planPrice(pick.plan)) +
    "</p></div>" +
    '<div class="shelf-body">' +
    (pick.unit
      ? '<p class="shelf-unit"><b>' +
        esc(decideUnitText(pick.unit)) +
        "</b><span>per benchmark task</span></p>"
      : '<p class="shelf-unit is-unknown"><b>?</b><span>cost per task unknown</span></p>') +
    facts +
    "</div>" +
    '<p class="shelf-why">' +
    esc(
      pick.tasks
        ? decidePriorities[priority].why
        : "No plan at this budget has a usable usage estimate, so this is the highest score.",
    ) +
    (balanced?.tasks && pick.tasks && balanced.tasks[0] >= pick.tasks[0] * 10
      ? " <b>That buys very little here: about " +
        esc(decideCountRange(pick.tasks)) +
        " tasks a month. " +
        esc(balanced.plan.name) +
        " covers " +
        Math.round(balanced.tasks[0] / pick.tasks[0]) +
        "× the work for " +
        (pick.score - balanced.score).toFixed(1) +
        " points less.</b>"
      : "") +
    (pick.row
      ? " Usage: " +
        decideEvidenceLabel(pick).replace(
          /^(<a[^>]*>)?(\w)/,
          (_, a = "", c) => a + c.toLowerCase(),
        ) +
        "."
      : "") +
    "</p>" +
    '<div class="shelf-actions">' +
    link(
      pick.plan.src,
      "See the plan at " + name.split(" ")[0],
      "button-primary",
    ) +
    '<button type="button" class="text-button" data-decide-compare>Chart the top plans</button></div>' +
    "</article>";
}

function decideDelta(
  other: DecideOption,
  pick: DecideOption,
  evaluation: string,
) {
  const points = other.score - pick.score;
  const unit = ["codingIndex", "intelligence"].includes(evaluation)
    ? " points"
    : " points";
  const scoreText =
    Math.abs(points) < 0.05
      ? "the same score"
      : Math.abs(points).toFixed(1).replace(/\.0$/, "") +
        unit +
        (points > 0 ? " higher" : " lower");
  let workText = "usage unknown";
  let workTone = "";
  if (other.tasks && pick.tasks) {
    const ratio = other.tasks[0] / pick.tasks[0];
    workTone = ratio >= 1.05 ? "is-up" : ratio <= 0.95 ? "is-down" : "";
    workText =
      ratio >= 1.05
        ? (ratio < 10 ? ratio.toFixed(1) : Math.round(ratio)) + "× the work"
        : ratio <= 0.95
          ? "about " +
            (ratio >= 0.1
              ? Math.round(ratio * 100) + "% of the work"
              : "1/" + Math.round(1 / ratio) + " of the work")
          : "about the same work";
  }
  return { scoreText, workText, workTone, points };
}
function renderDecideTradeoffs(
  options: DecideOption[],
  pick: DecideOption | undefined,
  evaluation: string,
  priority: string,
) {
  const host = $("decideTradeoffs");
  if (!pick) {
    host.innerHTML = "";
    return;
  }
  const top = decideTop(options);
  const rows: [string, string, DecideOption][] = [];
  const same = (a: DecideOption, b: DecideOption) =>
    a.plan === b.plan && a.model === b.model && a.effort === b.effort;
  for (const [key, entry] of Object.entries(decidePriorities)) {
    if (key === priority) continue;
    const option = decideBest(options, top, key);
    if (
      option &&
      !same(option, pick) &&
      !rows.some(([, , o]) => same(o, option))
    )
      rows.push([entry.title, entry.hint, option]);
  }
  const ceiling = pick.plan.price * 0.5;
  const cheaper = options.filter((o) => o.plan.price <= ceiling);
  const saver = cheaper.length
    ? decideBest(cheaper, decideTop(cheaper), priority)
    : undefined;
  if (saver && !rows.some(([, , o]) => same(o, saver)))
    rows.push([
      "If you want to spend less",
      "The same priority at " +
        moneyRounded(Math.floor(ceiling)) +
        " or under.",
      saver,
    ]);
  if (!rows.length) {
    host.innerHTML =
      '<p class="decide-note">' +
      esc(pick.plan.name) +
      " is the most capable plan and also covers the most work at this budget, so there is nothing to trade off.</p>";
    return;
  }
  host.innerHTML = rows
    .map(([title, hint, option]) => {
      const delta = decideDelta(option, pick, evaluation);
      return (
        '<article class="trade" data-plan="' +
        esc(option.plan.name) +
        '"><h3>' +
        esc(title) +
        '</h3><p class="trade-plan">' +
        providerMark(option.plan.name) +
        "<b>" +
        esc(option.plan.name) +
        "</b><span>" +
        esc(planPrice(option.plan)) +
        '</span></p><p class="trade-delta"><span class="' +
        (delta.points > 0.05
          ? "is-up"
          : delta.points < -0.05
            ? "is-down"
            : "") +
        '">' +
        esc(delta.scoreText) +
        '</span><span class="' +
        delta.workTone +
        '">' +
        esc(delta.workText) +
        '</span></p><p class="trade-hint">' +
        esc(hint) +
        " " +
        decideModelLabel(option) +
        ".</p></article>"
      );
    })
    .join("");
}

// Every model and level the plan offers, so the shown one can be changed and
// the cost of a higher reasoning level is visible next to its score.
function decideRunList(
  option: DecideOption,
  planOptions: DecideOption[],
  best: DecideOption | undefined,
  evaluation: string,
) {
  const name = option.plan.name;
  const rows = planOptions
    .map((run) => {
      const shown = run === option;
      let against = "";
      if (!shown && run.tasks && option.tasks) {
        const ratio = run.tasks[0] / option.tasks[0];
        against =
          ratio >= 1.05
            ? (ratio < 10 ? ratio.toFixed(1) : Math.round(ratio)) + "× the work"
            : ratio <= 0.95
              ? Math.max(1, Math.round(ratio * 100)) + "% of the work"
              : "same work";
      }
      return (
        '<button type="button" class="decide-run" data-decide-run="' +
        esc(decideRunKey(run)) +
        '" aria-pressed="' +
        shown +
        '"><span class="decide-run-name"><b>' +
        decideModelLabel(run) +
        "</b>" +
        (run === best ? '<span class="tag tag-value">Best value</span>' : "") +
        (shown ? '<span class="tag">Shown</span>' : "") +
        '</span><span data-label="Score">' +
        esc(decideScoreText(run.score, evaluation)) +
        '</span><span data-label="Work per month">' +
        (run.tasks ? "≈ " + esc(decideCountRange(run.tasks)) : "—") +
        (against ? "<small>" + esc(against) + "</small>" : "") +
        '</span><span data-label="Cost per task">' +
        esc(decideUnitText(run.unit)) +
        "</span></button>"
      );
    })
    .join("");
  return (
    '<div class="decide-runs" role="group" aria-label="Models and reasoning levels on ' +
    esc(name) +
    '"><p class="decide-runs-title"><b>Models and reasoning levels on this plan</b> Select one to show it in the list. Higher levels think longer, so they score more and use the plan up faster.</p>' +
    '<div class="decide-run decide-run-head" aria-hidden="true"><span>Model · level</span><span>Score</span><span>Work per month</span><span>Cost per task</span></div>' +
    rows +
    (best && option !== best
      ? '<button type="button" class="text-button" data-decide-reset="' +
        esc(name) +
        '">Back to best value: ' +
        decideModelLabel(best) +
        "</button>"
      : "") +
    "</div>"
  );
}
function decideRow(
  option: DecideOption,
  index: number,
  pick: DecideOption | undefined,
  evaluation: string,
  ceiling: number,
  maxTasks: number,
  planOptions: DecideOption[],
  best: DecideOption | undefined,
) {
  const name = option.plan.name;
  const open = decideExpanded === name;
  const features = data.planInclusions[name];
  const kind =
    option.open === true
      ? '<span class="tag tag-open">Open weights</span>'
      : "";
  const detail = open
    ? '<div class="decide-detail">' +
      decideRunList(option, planOptions, best, evaluation) +
      "<dl>" +
      "<div><dt>Models</dt><dd>" +
      esc(option.plan.models || "See provider") +
      "</dd></div>" +
      "<div><dt>Usage evidence</dt><dd>" +
      (option.row
        ? decideEvidenceLabel(option) +
          (option.row.method ? " · " + esc(option.row.method) : "")
        : "No allowance estimate") +
      "</dd></div>" +
      (features?.limits
        ? "<div><dt>Limits</dt><dd>" +
          esc(features.limits.summary || "") +
          "</dd></div>"
        : "") +
      (option.apiCost
        ? "<div><dt>Same task on the API</dt><dd>" +
          esc(taskCostMoney(option.apiCost)) +
          " per task at list prices</dd></div>"
        : "") +
      "</dl>" +
      '<p class="decide-detail-actions">' +
      link(option.plan.src, "Provider pricing page") +
      ' <button type="button" class="text-button" data-decide-add="' +
      esc(name) +
      '">' +
      (isComparedPlan(name) ? "In your comparison" : "Add to comparison") +
      "</button></p></div>"
    : "";
  return (
    '<article class="decide-row' +
    (option === pick ? " is-pick" : "") +
    '" role="listitem" data-plan="' +
    esc(name) +
    '">' +
    '<button type="button" class="decide-row-main" aria-expanded="' +
    open +
    '">' +
    '<span class="decide-rank">' +
    (index + 1) +
    "</span>" +
    '<span class="decide-plan">' +
    providerMark(name) +
    "<span><b>" +
    esc(name) +
    "</b><small>" +
    decideModelLabel(option) +
    "</small></span>" +
    (option === pick ? '<span class="tag tag-pick">The pick</span>' : "") +
    (decideChosen.has(name) && option !== best
      ? '<span class="tag">Your choice</span>'
      : "") +
    kind +
    "</span>" +
    '<span class="decide-cell decide-fee" data-label="Fee">' +
    esc(planPrice(option.plan)) +
    "</span>" +
    '<span class="decide-cell decide-score" data-label="' +
    decideScoreLabel(evaluation) +
    '"><b>' +
    esc(decideScoreText(option.score, evaluation)) +
    "</b>" +
    decideMeter(
      option.score,
      ceiling,
      "Score " + decideScoreText(option.score, evaluation),
    ) +
    "</span>" +
    '<span class="decide-cell decide-work" data-label="Work per month">' +
    (option.tasks
      ? "<b>≈ " +
        esc(decideCountRange(option.tasks)) +
        "</b><small>tasks · " +
        esc(decideMultipleText(option.multiple)) +
        " the fee</small>" +
        '<span class="decide-meter is-work" aria-hidden="true"><i style="inline-size:' +
        Math.max(1.5, (100 * option.tasks[0]) / maxTasks).toFixed(1) +
        '%"></i></span>'
      : "<small>Usage not published</small>") +
    "</span>" +
    '<span class="decide-cell decide-unit" data-label="Cost per task">' +
    (option.unit
      ? "<b>" + esc(decideUnitText(option.unit)) + "</b>"
      : "<small>—</small>") +
    "</span>" +
    '<svg class="decide-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>' +
    "</button>" +
    detail +
    "</article>"
  );
}

function renderDecideOpen(
  budget: number,
  evaluation: string,
  pick: DecideOption | undefined,
  inBudget: DecideOption[],
) {
  const section = $("decideOpen");
  const apiRuns = decideOpenApiRuns(evaluation);
  const openOptions = inBudget.filter((o) => o.open === true && o.tasks);
  const openPlan = openOptions.length
    ? decideBest(openOptions, decideTop(openOptions), "balanced")
    : undefined;
  const closedOptions = inBudget.filter((o) => o.open !== true && o.tasks);
  const closedPick =
    pick?.tasks && pick.open !== true
      ? pick
      : closedOptions.length
        ? decideBest(closedOptions, decideTop(closedOptions), "balanced")
        : undefined;
  const apiOpen = apiRuns[0];
  section.hidden = !closedPick || (!apiOpen && !openPlan);
  if (section.hidden || !closedPick?.tasks) return;
  type Bar = {
    label: string;
    sub: string;
    tasks: number;
    score: number;
    tone: string;
    multiple: string;
  };
  const bars: Bar[] = [
    {
      label: closedPick.plan.name + " subscription",
      sub: decideModelLabel(closedPick),
      tasks: closedPick.tasks[0],
      score: closedPick.score,
      tone: "sub",
      multiple: decideMultipleText(closedPick.multiple),
    },
  ];
  if (closedPick.apiCost)
    bars.push({
      label: "The same model, paid per token",
      sub: esc(moneyRounded(budget)) + " of API credit",
      tasks: budget / closedPick.apiCost,
      score: closedPick.score,
      tone: "api",
      multiple: "1×",
    });
  if (openPlan?.tasks)
    bars.push({
      label: openPlan.plan.name + " subscription",
      sub: decideModelLabel(openPlan) + " · open weights",
      tasks: openPlan.tasks[0],
      score: openPlan.score,
      tone: "open-sub",
      multiple: decideMultipleText(openPlan.multiple),
    });
  if (apiOpen)
    bars.push({
      label: apiOpen.model + ", paid per token",
      sub:
        "Best open-weight score · " +
        esc(moneyRounded(budget)) +
        " of API credit in a tool such as OpenCode",
      tasks: budget / apiOpen.cost,
      score: apiOpen.score,
      tone: "open-api",
      multiple: "1×",
    });
  const max = Math.max(...bars.map((b) => b.tasks));
  $("decideOpenChart").innerHTML =
    '<p class="open-chart-title">Benchmark tasks ' +
    esc(moneyRounded(budget)) +
    " covers in a month</p>" +
    bars
      .map(
        (bar) =>
          '<div class="open-bar tone-' +
          bar.tone +
          '"><p><b>' +
          esc(bar.label) +
          "</b><small>" +
          bar.sub +
          '</small></p><div class="open-track" style="--share:' +
          Math.max(0.004, bar.tasks / max).toFixed(4) +
          '"><i></i><span>≈ ' +
          esc(decideCount(bar.tasks)) +
          ' tasks</span></div><p class="open-meta"><span>Score ' +
          esc(decideScoreText(bar.score, evaluation)) +
          "</span><span>" +
          esc(bar.multiple) +
          " the money</span></p></div>",
      )
      .join("");
  const reference = apiOpen
    ? {
        tasks: budget / apiOpen.cost,
        score: apiOpen.score,
        name: apiOpen.model + " through an API",
      }
    : openPlan?.tasks
      ? {
          tasks: openPlan.tasks[0],
          score: openPlan.score,
          name: openPlan.plan.name,
        }
      : null;
  if (!reference) return;
  const workRatio = closedPick.tasks[0] / reference.tasks;
  const points = closedPick.score - reference.score;
  const times = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
  const headline =
    workRatio >= 1 && points >= 0
      ? "No. At this budget the open route costs more per task and scores lower."
      : workRatio >= 1
        ? "Not at this budget. The open model scores higher here, but covers far less work."
        : points >= 0
          ? "For volume, yes. For capability, no."
          : "Yes. At this budget the open route is ahead on both counts.";
  $("decideOpenVerdict").innerHTML =
    '<p class="open-headline">' +
    esc(headline) +
    "</p><p>" +
    esc(closedPick.plan.name) +
    " covers about <b>" +
    esc(times(Math.max(workRatio, 1 / workRatio))) +
    "× " +
    (workRatio >= 1 ? "more" : "less") +
    "</b> work than " +
    esc(reference.name) +
    " for the same " +
    esc(moneyRounded(budget)) +
    ", and scores <b>" +
    esc(Math.abs(points).toFixed(1).replace(/\.0$/, "")) +
    " points " +
    (points >= 0 ? "higher" : "lower") +
    "</b>.</p>" +
    "<p>The reason is subsidy. Frontier labs sell subscription usage far below their own API prices" +
    (closedPick.multiple
      ? ": this plan includes about " +
        esc(decideMultipleText(closedPick.multiple)) +
        " its fee in usage"
      : "") +
    ". Open-weight models are cheap per token, but pay-per-token access gives you exactly what you pay for" +
    (openPlan?.multiple
      ? ", and the best open-weight plan here, " +
        esc(openPlan.plan.name) +
        ", includes about " +
        esc(decideMultipleText(openPlan.multiple)) +
        " its fee"
      : "") +
    ".</p>" +
    "<p>Open models still make sense when you need to run the model yourself, keep data on your own hardware, or avoid a single vendor. They are not the cheaper way to get the same work done.</p>" +
    '<p class="decide-note">Open-weight status checked ' +
    esc(data.openWeights.checked) +
    ". Pay-per-token bars use the measured API cost of a benchmark task at the provider’s list prices.</p>";
}

let decideShowAll = false;
const decidePreview = 12;
function decideState() {
  const budget = decideBudgetValue();
  const evaluation = $("decideBenchmark").value;
  const priority = decidePriority();
  const plans = [...decideOptions(evaluation).values()].filter(
    (options) => options.length && options[0].plan.price <= budget,
  );
  const options = plans.flat();
  const top = decideTop(options);
  decideWeak = decideGuard(options, evaluation, budget);
  const pick = options.length ? decideBest(options, top, priority) : undefined;
  return {
    budget,
    evaluation,
    priority,
    plans,
    options,
    top,
    pick,
    weak: decideWeak,
  };
}
function renderDecide() {
  const { budget, evaluation, priority, plans, options, top, pick } =
    decideState();
  const sort = $("decideSort").value;
  const kind = $("decideKind").value;
  for (const chip of document.querySelectorAll<HTMLButtonElement>(
    ".budget-chips [data-budget]",
  ))
    chip.setAttribute(
      "aria-pressed",
      String(Number(chip.dataset.budget) === budget),
    );
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-priority]",
  ))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.priority === priority),
    );
  const everything = [...decideOptions(evaluation).values()].flat();
  const ceiling = Math.max(1, ...everything.map((o) => o.score));
  renderDecidePick(
    pick,
    budget,
    evaluation,
    ceiling,
    priority,
    priority === "capable" && options.length
      ? decideBest(options, top, "balanced")
      : undefined,
  );
  renderDecideTradeoffs(options, pick, evaluation, priority);
  // One row per plan: the model and level the visitor chose for it, otherwise
  // its best-value run for the chosen priority (the pick itself on the picked
  // plan), or its highest score when the list is sorted by capability.
  const bestOf = new Map<DecideOption, DecideOption | undefined>();
  const optionsOf = new Map<DecideOption, DecideOption[]>();
  const perPlan = plans.map((planOptions) => {
    const best =
      pick && planOptions[0].plan === pick.plan
        ? pick
        : decidePlanBest(planOptions, priority);
    const chosen = decideChosen.get(planOptions[0].plan.name);
    const shown =
      (chosen && planOptions.find((o) => decideRunKey(o) === chosen)) ||
      (sort === "score" && best !== pick
        ? [...planOptions].sort(
            (a, b) =>
              Number(Boolean(b.tasks)) - Number(Boolean(a.tasks)) ||
              b.score - a.score ||
              decideWork(b) - decideWork(a),
          )[0]
        : best);
    bestOf.set(shown, best);
    optionsOf.set(shown, planOptions);
    return shown;
  });
  $("decidePriorityHint").textContent = decidePriorities[priority].plain;
  $("decideScoreHow").textContent =
    evaluation === "overall"
      ? "How capable the model is, out of 100. It averages three public benchmarks (FrontierCode for repository coding, Terminal-Bench for command line work and the AA Intelligence Index for general reasoning), each counted as a share of the best score any indexed model reaches. Higher means it handles harder work with fewer corrections. Choose a single benchmark above to see whether the ranking holds."
      : "The plan’s result on the benchmark chosen above. Higher means it handles harder work with fewer corrections. Change the benchmark to see whether the ranking holds.";
  const ranked = decideRank(
    perPlan.filter((o) => !kind || o.open === (kind === "open")),
    sort,
    top,
    priority,
  );
  const shown = decideShowAll ? ranked : ranked.slice(0, decidePreview);
  const maxTasks = Math.max(1, ...ranked.map((o) => o.tasks?.[0] ?? 0));
  $("decideList").innerHTML = ranked.length
    ? '<div class="decide-row decide-row-head" aria-hidden="true"><span></span><span>Plan and best-value model</span><span>Fee</span><span>' +
      decideScoreLabel(evaluation) +
      "</span><span>Work per month</span><span>Cost per task</span><span></span></div>" +
      shown
        .map((o, i) =>
          decideRow(
            o,
            i,
            pick,
            evaluation,
            ceiling,
            maxTasks,
            optionsOf.get(o) ?? [o],
            bestOf.get(o),
          ),
        )
        .join("")
    : '<p class="empty">No plans match. Raise the budget or show all plans.</p>';
  const more = $("decideMore");
  more.hidden = ranked.length <= decidePreview;
  more.textContent = decideShowAll
    ? "Show the top " + decidePreview
    : "Show all " + ranked.length + " plans";
  more.setAttribute("aria-expanded", String(decideShowAll));
  const affordable = data.catalog.filter(
    (plan) => plan.billingUnit !== "seat" && plan.price <= budget,
  );
  const scored = new Set(plans.map((o) => o[0].plan.name));
  const unscored = affordable.filter((plan) => !scored.has(plan.name));
  $("decideListNote").textContent =
    plans.length +
    " of " +
    affordable.length +
    " plans up to " +
    moneyRounded(budget) +
    " have " +
    (evaluation === "overall"
      ? "an overall score"
      : "a " + decideEvaluationNames[evaluation] + " score") +
    ". Each row shows the model and reasoning level that is the best value on that plan for your priority, not its most expensive one. Open a row to compare or switch models." +
    (evaluation === "terminal"
      ? " Only runs in the shared mini-swe-agent harness count here, so every model is scored the same way."
      : "");
  $("decideUnknown").innerHTML = unscored.length
    ? "No score on this benchmark yet: " +
      unscored
        .slice(0, 14)
        .map((plan) => esc(plan.name))
        .join(", ") +
      (unscored.length > 14 ? " and " + (unscored.length - 14) + " more" : "") +
      "."
    : "";
  renderDecideOpen(budget, evaluation, pick, options);
}

for (const chip of document.querySelectorAll<HTMLButtonElement>(
  ".budget-chips [data-budget]",
))
  chip.addEventListener("click", () => {
    $("decideBudget").value = chip.dataset.budget ?? "200";
    renderDecide();
  });
$("decideBudget").addEventListener("input", renderDecide);
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-priority]",
))
  button.addEventListener("click", () => {
    $("decidePriority").value = button.dataset.priority ?? "balanced";
    renderDecide();
  });
$("decideMore").addEventListener("click", () => {
  decideShowAll = !decideShowAll;
  renderDecide();
});
for (const id of ["decideBenchmark", "decideSort", "decideKind"] as const)
  $(id).addEventListener("change", renderDecide);
$("decide").addEventListener("click", (event) => {
  const target = eventElement(event);
  const run = target?.closest<HTMLElement>("[data-decide-run]");
  const reset = target?.closest<HTMLElement>("[data-decide-reset]");
  if (run || reset) {
    const name =
      (run || reset)?.closest<HTMLElement>("[data-plan]")?.dataset.plan ?? "";
    if (run) decideChosen.set(name, run.dataset.decideRun ?? "");
    else decideChosen.delete(name);
    renderDecide();
    document
      .querySelector<HTMLElement>(
        '.decide-row[data-plan="' +
          CSS.escape(name) +
          '"] ' +
          (run ? '.decide-run[aria-pressed="true"]' : ".decide-row-main"),
      )
      ?.focus();
    return;
  }
  const add = target?.closest<HTMLElement>("[data-decide-add]");
  if (add) {
    toggleComparedPlan(add.dataset.decideAdd ?? "");
    renderDecide();
    return;
  }
  if (target?.closest("[data-decide-compare]")) {
    const { plans, top, priority, pick } = decideState();
    const names = decideRank(
      plans.map((options) => decidePlanBest(options, priority)),
      "value",
      top,
      priority,
    ).map((o) => o.plan.name);
    const chosen = distinct([pick?.plan.name, ...names].filter(present)).slice(
      0,
      4,
    );
    if (chosen.length) setComparedPlans(chosen);
    openGuideRoute("compare");
    return;
  }
  const row = target?.closest<HTMLElement>(".decide-row-main");
  if (row) {
    const name = row.closest<HTMLElement>("[data-plan]")?.dataset.plan ?? "";
    decideExpanded = decideExpanded === name ? "" : name;
    renderDecide();
    document
      .querySelector<HTMLElement>(
        '.decide-row[data-plan="' + CSS.escape(name) + '"] .decide-row-main',
      )
      ?.focus();
  }
});
