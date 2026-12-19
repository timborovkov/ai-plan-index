// Benchmark leaderboards and blends on the Models page (`?view=benchmarks`).
// Single benchmarks keep their published units. A blend converts each
// component to a 0–100 position among the indexed models and averages the
// components a model has, so ratings and percentages can be combined.
type BoardRow = {
  model: string;
  effort: string;
  score: number;
  cost: number | null;
  source: string;
  context?: string;
  note?: string;
};
type BoardBenchmark = {
  id: string;
  name: string;
  family: string;
  unit: "percent" | "elo" | "score";
  source: string | null | undefined;
  measures: string;
  rows: BoardRow[];
};
type BlendEntry = {
  model: string;
  score: number;
  parts: { benchmark: BoardBenchmark; row: BoardRow; position: number }[];
};

const boardFamilies: [string, string][] = [
  ["index", "Published indexes"],
  ["work", "Economic work (GDP)"],
  ["gdpx", "GDPx fields"],
  ["coding", "Coding"],
  ["agentic", "Agents and automation"],
  ["domain", "Finance, law and medicine"],
  ["reasoning", "Reasoning and science"],
];
let boardCatalog: Map<string, BoardBenchmark> | null = null;
let boardCustom: string[] = [];

function boardIndexedBenchmarks(): BoardBenchmark[] {
  const rows = (id: string) =>
    data.benchmarkCosts.flatMap((r): BoardRow[] => {
      const score = id === "frontier" ? r.pass : r.aaScore;
      const cost = id === "frontier" ? r.fcTask : r.aaTask;
      const source = id === "frontier" ? r.fcSource : r.aaSource;
      return finite(score) && source
        ? [
            {
              model: r.model,
              effort: r.effort,
              score,
              cost: cost ?? null,
              source,
            },
          ]
        : [];
    });
  const agentRows = (component: "atlas" | null) => {
    const seen = new Set<string>();
    return data.codingAgentIndex.flatMap((r): BoardRow[] => {
      const key = frontierKey(r.model, r.effort);
      if (seen.has(key)) return [];
      seen.add(key);
      // The same reference agent per model family as Compare.
      const run = codingAgentRun(r);
      if (!run) return [];
      return [
        {
          model: run.model,
          effort: run.effort,
          score: component ? run.components.atlas : run.score,
          cost: component ? null : run.costPerTask,
          source: run.source,
          context: [run.harness, run.settings].filter(Boolean).join(" · "),
        },
      ];
    });
  };
  const repository = (id: "ramp" | "deepswe") =>
    data[id].map((r) => ({
      model: r.model,
      effort: r.effort,
      score: repositoryPercent(r),
      cost: r.costPerAttempt ?? null,
      source: r.source || data.sources[id],
      context: [r.publisher, r.harness].filter(Boolean).join(" · "),
    }));
  return [
    {
      id: "codingIndex",
      family: "index",
      unit: "score",
      rows: agentRows(null),
      measures:
        "Artificial Analysis' blend of FrontierCode, Terminal-Bench and SWE-Atlas QnA, run in each provider's own coding agent.",
    },
    {
      id: "intelligence51",
      family: "index",
      unit: "score",
      rows: data.intelligence51.map((r) => ({
        model: r.model,
        effort: r.effort,
        score: r.score,
        cost: r.costPerTask,
        source: r.source,
        context: r.configuration,
      })),
      measures:
        "Artificial Analysis' composite of nine evaluations, including GDP.pdf, AA-Briefcase, AutomationBench, Terminal-Bench and FrontierCode.",
    },
    {
      id: "intelligence",
      family: "index",
      unit: "score",
      rows: rows("intelligence"),
      measures:
        "The previous version of the Artificial Analysis composite; not comparable with v5.1.",
    },
    {
      id: "frontier",
      family: "coding",
      unit: "percent",
      rows: rows("frontier"),
      measures: "Repository coding tasks, scored with partial credit.",
    },
    {
      id: "terminal",
      family: "coding",
      unit: "percent",
      rows: data.aaTerminalRuns
        .filter((r) => r.harness === "mini-swe-agent")
        .map((r) => ({
          model: r.model,
          effort: r.effort,
          score: 100 * r.fraction,
          cost: r.costPerTrial ?? null,
          source: r.source,
          context: r.harness,
        })),
      measures:
        "Command-line tasks in a terminal, all models in the shared mini-swe-agent harness.",
    },
    {
      id: "atlas",
      family: "coding",
      unit: "percent",
      rows: agentRows("atlas"),
      measures: "Questions about a real codebase, answered by a coding agent.",
    },
    {
      id: "deepswe",
      family: "coding",
      unit: "percent",
      rows: repository("deepswe"),
      measures: "Repository engineering tasks, pass@1.",
    },
    {
      id: "ramp",
      family: "coding",
      unit: "percent",
      rows: repository("ramp"),
      measures: "500 real repository fixes in each provider's coding agent.",
    },
  ].map((b) => ({
    ...b,
    name: plotEvaluations[b.id].name,
    source: plotEvaluations[b.id].source,
  })) as BoardBenchmark[];
}

function boardBenchmarks() {
  if (boardCatalog) return boardCatalog;
  const byBenchmark = new Map<string, BoardRow[]>();
  for (const r of data.benchmarkFeed.results) {
    const list = byBenchmark.get(r.benchmark) ?? [];
    list.push({
      model: r.model,
      effort: r.effort,
      score: r.score,
      cost: r.cost,
      source: r.source,
      note: r.note,
    });
    byBenchmark.set(r.benchmark, list);
  }
  boardCatalog = new Map(
    [
      ...boardIndexedBenchmarks(),
      ...data.benchmarkFeed.benchmarks.map((b) => ({
        ...b,
        rows: byBenchmark.get(b.id) ?? [],
      })),
    ]
      .filter((b) => b.rows.length)
      .map((b) => [b.id, b]),
  );
  return boardCatalog;
}

// Each model's best result on one benchmark, at whichever level reached it.
function boardBest(benchmark: BoardBenchmark) {
  const best = new Map<string, BoardRow>();
  for (const row of benchmark.rows) {
    const key = frontierKey(row.model, "");
    const current = best.get(key);
    if (!current || row.score > current.score) best.set(key, row);
  }
  return best;
}

function boardPositions(benchmark: BoardBenchmark, scale: string) {
  const best = boardBest(benchmark);
  const values = [...best.values()].map((r) => r.score);
  const low = Math.min(...values),
    high = Math.max(...values);
  const positions = new Map<string, number>();
  if (values.length < 2) return { best, positions };
  for (const [key, row] of best) {
    if (scale === "range")
      positions.set(
        key,
        high > low ? (100 * (row.score - low)) / (high - low) : 50,
      );
    else {
      // Percentile rank: share of the other models this result beats, ties half.
      const below = values.filter((v) => v < row.score).length;
      const ties = values.filter((v) => v === row.score).length - 1;
      positions.set(key, (100 * (below + ties / 2)) / (values.length - 1));
    }
  }
  return { best, positions };
}

function boardBlend(ids: string[], minimum: number, scale: string) {
  const catalog = boardBenchmarks();
  const components = ids.flatMap((id) => catalog.get(id) ?? []);
  const entries = new Map<string, BlendEntry>();
  for (const benchmark of components) {
    const { best, positions } = boardPositions(benchmark, scale);
    for (const [key, position] of positions) {
      const row = best.get(key) as BoardRow;
      const entry = entries.get(key) ?? {
        model: row.model,
        score: 0,
        parts: [],
      };
      entry.parts.push({ benchmark, row, position });
      entries.set(key, entry);
    }
  }
  const ranked = [...entries.values()]
    .filter((e) => e.parts.length >= minimum)
    .map((e) => ({
      ...e,
      score: e.parts.reduce((sum, p) => sum + p.position, 0) / e.parts.length,
    }))
    .sort((a, b) => b.score - a.score || a.model.localeCompare(b.model));
  const left = entries.size - ranked.length;
  return { components, ranked, left };
}

// Standard competition ranking: tied scores share a rank (1, 2, 2, 4).
function boardRanks(scores: number[]) {
  return scores.map((score, i) =>
    i > 0 && score === scores[i - 1] ? scores.indexOf(score) + 1 : i + 1,
  );
}
function boardFormat(unit: string, score: number) {
  return unit === "percent"
    ? score.toFixed(1) + "%"
    : unit === "elo"
      ? int.format(score)
      : score.toFixed(1);
}
function boardUnitLabel(unit: string) {
  return unit === "percent"
    ? "Score"
    : unit === "elo"
      ? "Rating"
      : "Index points";
}
// The cheapest plan for a run, by Compare's own subscription cost per task:
// monthly fee ÷ (estimated API-equivalent allowance ÷ API cost per task), with
// the same allowance, effort-matching and quota-estimate rules.
type BoardPlanCost = { plan: PublishedPlan; range: ValueRange };
let boardAllowances: Map<
  string,
  { plan: PublishedPlan; row: ComparableAllowance }[]
> | null = null;
function boardPlanAllowances() {
  if (boardAllowances) return boardAllowances;
  boardAllowances = new Map();
  for (const plan of data.catalog) {
    if (plan.metered || !positive(plan.price)) continue;
    for (const row of scoreAllowanceCandidates(plan)) {
      const key = frontierKey(row.workloadModel, "");
      const list = boardAllowances.get(key) ?? [];
      list.push({ plan, row });
      boardAllowances.set(key, list);
    }
  }
  return boardAllowances;
}
function boardSubscriptionCost(run: BoardRow): BoardPlanCost | null {
  if (!positive(run.cost)) return null;
  let best: BoardPlanCost | null = null;
  const done = new Set<PublishedPlan>();
  // Within a plan, Compare uses the allowance with the strongest evidence,
  // not whichever estimate is cheapest.
  const candidates = [
    ...(boardPlanAllowances().get(frontierKey(run.model, "")) ?? []),
  ].sort(
    (a, b) =>
      comparisonEvidencePriority(a.row) - comparisonEvidencePriority(b.row),
  );
  for (const { plan, row } of candidates) {
    if (done.has(plan)) continue;
    const item = budgetScenario(row, run.effort);
    if (
      !allowanceMatches(item.row, run.effort) ||
      !item.value ||
      item.row.taskCostComparable === false
    )
      continue;
    const range = subscriptionTaskCost(item.value, run.cost, plan.price);
    if (!range) continue;
    done.add(plan);
    // Across plans, judge each at its least favorable endpoint.
    if (!best || range[1] < best.range[1]) best = { plan, range };
  }
  return best;
}
function boardCostCell(run: BoardRow) {
  if (run.cost == null) return "";
  const subscription = boardSubscriptionCost(run);
  return subscription
    ? "<b>" +
        budgetRange(subscription.range, costRatio) +
        "</b> per task on " +
        esc(subscription.plan.name) +
        "<small>" +
        measure(run.cost) +
        " at API prices</small>"
    : measure(run.cost) +
        " per task at API prices<small>No plan quota estimate for this model and level</small>";
}
function boardModelPlans(model: string) {
  return data.catalog.filter((plan) => planListsModel(plan, model)).length;
}
function boardModelCell(model: string, detail: string) {
  const plans = boardModelPlans(model);
  return (
    '<td class="name">' +
    modelNameLink(model) +
    "<small>" +
    [detail, plans ? plans + (plans === 1 ? " plan" : " plans") : ""]
      .filter(Boolean)
      .map(esc)
      .join(" · ") +
    "</small></td>"
  );
}
function boardBar(share: number) {
  const width = Math.max(2, Math.min(100, share));
  return (
    '<span class="board-bar" aria-hidden="true"><span style="--bar-width:' +
    width.toFixed(1) +
    '%"></span></span>'
  );
}

function boardOptions() {
  const catalog = boardBenchmarks();
  const blends = data.benchmarkBlends
    .map(
      (b) =>
        '<option value="blend:' + esc(b.id) + '">' + esc(b.name) + "</option>",
    )
    .join("");
  const groups = boardFamilies
    .map(([family, label]) => {
      const options = [...catalog.values()]
        .filter((b) => b.family === family)
        .map(
          (b) =>
            '<option value="' +
            esc(b.id) +
            '">' +
            esc(b.name) +
            " · " +
            boardBest(b).size +
            " models</option>",
        )
        .join("");
      return options
        ? '<optgroup label="' + esc(label) + '">' + options + "</optgroup>"
        : "";
    })
    .join("");
  $("boardPick").innerHTML =
    '<optgroup label="Blends">' +
    blends +
    '<option value="custom">Build your own blend</option></optgroup>' +
    groups;
  $("boardSet").innerHTML = boardFamilies
    .map(([family, label]) => {
      const boxes = [...catalog.values()]
        .filter((b) => b.family === family)
        .map(
          (b) =>
            '<label class="check"><input type="checkbox" value="' +
            esc(b.id) +
            '"> ' +
            esc(b.name) +
            " <small>" +
            boardBest(b).size +
            "</small></label>",
        )
        .join("");
      return boxes
        ? "<fieldset><legend>" +
            esc(label) +
            "</legend>" +
            boxes +
            "</fieldset>"
        : "";
    })
    .join("");
}

function renderBoard() {
  if (!$("boardPick").options.length) boardOptions();
  // Allowance estimates follow Compare's usage and quota-estimate settings.
  boardAllowances = null;
  const pick = $("boardPick").value;
  const scale = $("boardScale").value;
  const custom = pick === "custom";
  const blend = pick.startsWith("blend:")
    ? data.benchmarkBlends.find((b) => "blend:" + b.id === pick)
    : null;
  $("boardBuilder").hidden = !custom;
  $("boardScaleField").hidden = !(blend || custom);
  $("boardLevelsField").hidden = Boolean(blend || custom);
  const chosen = new Set(boardCustom);
  for (const box of $("boardSet").querySelectorAll<HTMLInputElement>("input"))
    box.checked = chosen.has(box.value);
  if (blend || custom) {
    const ids = blend ? blend.components : boardCustom;
    const minimum = blend
      ? blend.minimum
      : Math.max(Math.min(ids.length, 2), Math.ceil(ids.length / 2));
    renderBoardBlend(
      blend?.name ?? "Your blend",
      blend?.question ?? "",
      ids,
      minimum,
      scale,
    );
  } else {
    const benchmark = boardBenchmarks().get(pick);
    if (benchmark) renderBoardBenchmark(benchmark);
  }
  refreshMobileTable("boardBody");
}

function renderBoardBenchmark(benchmark: BoardBenchmark) {
  $("boardTable").hidden = false;
  const levels = $("boardLevels").checked;
  const rows = (levels ? benchmark.rows : [...boardBest(benchmark).values()])
    .slice()
    .sort((a, b) => b.score - a.score || a.model.localeCompare(b.model));
  const scores = rows.map((r) => r.score);
  const low = Math.min(...scores),
    high = Math.max(...scores);
  const ranks = boardRanks(scores);
  const hasCost = rows.some((r) => r.cost != null);
  $("boardSummary").innerHTML =
    "<h2>" +
    esc(benchmark.name) +
    "</h2><p>" +
    esc(benchmark.measures) +
    '</p><p class="count-note">' +
    [
      boardBest(benchmark).size + " indexed models",
      levels
        ? rows.length + " model and level results"
        : "each model at its best reported level",
      hasCost
        ? "cost per task on the cheapest plan that includes the model, from its estimated allowance, as in Compare"
        : "no task costs published",
      link(benchmark.source, "Source"),
    ]
      .filter(Boolean)
      .join(" · ") +
    "</p>";
  $("boardBody").innerHTML = rows
    .map((r, i) => {
      const share =
        benchmark.unit === "percent"
          ? r.score
          : high > low
            ? 8 + (92 * (r.score - low)) / (high - low)
            : 100;
      return (
        '<tr><td class="num">' +
        ranks[i] +
        "</td>" +
        boardModelCell(
          r.model,
          [r.effort, r.context].filter(Boolean).join(" · "),
        ) +
        '<td class="num board-score">' +
        link(r.source, boardFormat(benchmark.unit, r.score)) +
        boardBar(share) +
        "<small>" +
        boardUnitLabel(benchmark.unit) +
        '</small></td><td class="more">' +
        (r.cost != null
          ? boardCostCell(r)
          : hasCost
            ? "Task cost unpublished"
            : "") +
        (r.note ? "<small>" + esc(r.note) + "</small>" : "") +
        "</td></tr>"
      );
    })
    .join("");
}

function renderBoardBlend(
  name: string,
  question: string,
  ids: string[],
  minimum: number,
  scale: string,
) {
  if (ids.length < 2) {
    $("boardSummary").innerHTML =
      "<h2>" +
      esc(name) +
      "</h2><p>Tick at least two benchmarks above to build a blend.</p>";
    $("boardBody").innerHTML = "";
    $("boardTable").hidden = true;
    return;
  }
  $("boardTable").hidden = false;
  const { components, ranked, left } = boardBlend(ids, minimum, scale);
  const method =
    scale === "range"
      ? "Each benchmark is rescaled so its lowest indexed result is 0 and its highest is 100"
      : "Each benchmark is converted to a percentile rank among the indexed models: 100 beats every other model, 50 sits in the middle";
  $("boardSummary").innerHTML =
    "<h2>" +
    esc(name) +
    "</h2>" +
    (question ? "<p>" + esc(question) + "</p>" : "") +
    '<p class="board-components">' +
    components
      .map(
        (b) =>
          "<span>" +
          (link(b.source, b.name) || esc(b.name)) +
          " <small>" +
          boardBest(b).size +
          "</small></span>",
      )
      .join("") +
    '</p><p class="count-note">' +
    esc(
      method +
        ", using each model's best reported level. The blend averages the components a model has; it needs " +
        minimum +
        " of " +
        components.length +
        ". " +
        ranked.length +
        " models qualify" +
        (left
          ? "; " +
            left +
            " more have fewer than " +
            minimum +
            " of these results"
          : "") +
        ". This is this index's own blend, not a published score.",
    ) +
    "</p>";
  const blendRanks = boardRanks(ranked.map((entry) => entry.score));
  $("boardBody").innerHTML = ranked
    .map((entry, i) => {
      const parts = entry.parts
        .slice()
        .sort((a, b) => b.position - a.position)
        .map(
          (p) =>
            "<li><span>" +
            esc(p.benchmark.name) +
            "</span> " +
            link(p.row.source, boardFormat(p.benchmark.unit, p.row.score)) +
            " <small>" +
            esc(p.row.effort) +
            " · " +
            (scale === "range"
              ? p.position.toFixed(0) + "% of range"
              : "percentile " + p.position.toFixed(0)) +
            "</small></li>",
        )
        .join("");
      const strongest = entry.parts.reduce((a, b) =>
        b.position > a.position ? b : a,
      );
      return (
        '<tr><td class="num">' +
        blendRanks[i] +
        "</td>" +
        boardModelCell(
          entry.model,
          "Strongest on " + strongest.benchmark.name,
        ) +
        '<td class="num board-score"><b>' +
        entry.score.toFixed(1) +
        "</b>" +
        boardBar(entry.score) +
        '<small>Blend, 0–100</small></td><td class="more"><details class="inline"><summary>' +
        entry.parts.length +
        " of " +
        components.length +
        ' benchmarks</summary><ul class="board-parts">' +
        parts +
        "</ul></details></td></tr>"
      );
    })
    .join("");
}

$("boardPick").addEventListener("change", renderBoard);
$("boardScale").addEventListener("change", renderBoard);
$("boardLevels").addEventListener("change", renderBoard);
$("boardSet").addEventListener("change", () => {
  boardCustom = Array.from(
    $("boardSet").querySelectorAll<HTMLInputElement>("input:checked"),
    (box) => box.value,
  );
  renderBoard();
});
// Options exist before shared URL state is restored.
boardOptions();
