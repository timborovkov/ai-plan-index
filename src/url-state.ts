// Defaults come from a fully initialized page. Only share values that changed.
function setupSharedState() {
  const fields = new Map<
    string,
    { read: () => unknown; write: (value: string) => void; initial: string }
  >();
  function field(
    key: string,
    read: () => unknown,
    write: (value: string) => void,
  ) {
    fields.set(key, { read, write, initial: String(read()) });
  }
  function control(
    key: string,
    el: HTMLInputElement | HTMLSelectElement,
    refresh?: () => void,
  ) {
    const checkbox = el instanceof HTMLInputElement && el.type === "checkbox";
    field(
      key,
      () => (checkbox ? Number(el.checked) : el.value),
      (value) => {
        if (
          el instanceof HTMLSelectElement &&
          !Array.from(el.options).some((o) => o.value === value)
        )
          return;
        if (checkbox) el.checked = value === "1";
        else {
          const previous = el.value;
          el.value = value;
          if (!el.validity?.valid) el.value = previous;
        }
        refresh?.();
      },
    );
  }
  field(
    "metric",
    () => stages[usageMetric].id,
    (value) => {
      const index = stages.findIndex((stage) => stage.id === value);
      if (index >= 0) usageMetric = index;
    },
  );
  const ids = [
    "showLevels",
    "allowEffortEstimates",
    "plotScale",
    "plotBenchmark",
    "plotValue",
    "useShare",
    "useTaskResets",
    "budgetMax",
    "budgetProvider",
    "budgetModel",
    "budgetPublished",
    "budgetMetric",
    "capSearch",
    "capType",
    "capCloud",
    "capCurrent",
    "modelSearch",
    "modelRoute",
    "benchmarkSearch",
    "repositoryBenchmark",
    "boardPick",
    "boardScale",
    "boardLevels",
    "cloudSearch",
    "planSearch",
    "planCategory",
    "planCloud",
    "planAgent",
    "budgetMix",
    "cacheMix",
    "compareSearch",
    "compareSort",
    "compareHosted",
    "decideBudget",
    "decidePriority",
    "decideBenchmark",
    "decideWork",
    "decideSort",
    "decideKind",
  ] as const;
  const aliases: Record<string, string> = {
    decideBudget: "budget",
    decidePriority: "priority",
    decideBenchmark: "by",
    decideWork: "work",
    decideSort: "order",
    decideKind: "kind",
    plotBenchmark: "benchmark",
    boardPick: "board",
    boardScale: "blendScale",
    boardLevels: "levels",
    plotValue: "x",
    useShare: "use",
    useTaskResets: "resets",
  };
  for (const id of ids)
    control(
      aliases[id] || id,
      $(id),
      id === "budgetProvider" ? updateBudgetModels : undefined,
    );
  field(
    "direction",
    () => $("budgetDirection").value,
    (value) => {
      if (["asc", "desc"].includes(value)) $("budgetDirection").value = value;
    },
  );
  field(
    "figure",
    () => $("comparisonSpread").dataset.figure,
    (value) => {
      if (["values", "score"].includes(value)) showComparisonFigure(value);
    },
  );
  field("tiers", () => tierMeasure, setTierMeasure);
  field(
    "blend",
    () => boardCustom.join(","),
    (value) => {
      boardCustom = value.split(",").filter((id) => boardBenchmarks().has(id));
    },
  );
  field(
    "exactModel",
    () => exactModel,
    (value) => {
      exactModel = value;
    },
  );
  field(
    "allowancePlan",
    () => capacityPlanFilter.join("|"),
    (value) => {
      capacityPlanFilter = value.split("|").filter(Boolean);
    },
  );
  field(
    "usageScenarios",
    () => JSON.stringify([...monthlyValueChoices]),
    (value) => {
      let entries: unknown;
      try {
        entries = JSON.parse(value);
      } catch {
        return;
      }
      if (!Array.isArray(entries)) return;
      monthlyValueChoices.clear();
      for (const entry of entries)
        if (
          Array.isArray(entry) &&
          entry.length === 2 &&
          planByName.has(entry[0]) &&
          typeof entry[1] === "string"
        )
          monthlyValueChoices.set(entry[0], entry[1]);
    },
  );
  field(
    "rank",
    () => scoreRank,
    (value) => {
      if (["score", "cost", "fee"].includes(value)) scoreRank = value;
    },
  );
  field(
    "point",
    () => scoreSelection || "",
    (value) => {
      scoreSelection = value;
    },
  );
  field(
    "highlights",
    () =>
      scoreHighlights === null
        ? ""
        : JSON.stringify([...scoreHighlights.values()]),
    restoreScoreHighlights,
  );
  field(
    "focus",
    () => scoreFocus,
    (value) => {
      scoreFocus = value;
    },
  );
  field(
    "runs",
    () =>
      JSON.stringify(
        comparedPlans.flatMap((name) => {
          const choice = scoreChoices.get(name);
          return choice ? [[name, choice.model, choice.effort]] : [];
        }),
      ),
    restoreScoreChoices,
  );
  function sort<Key>(
    key: string,
    read: () => Sort<Key>,
    write: (value: Sort<Key>) => void,
    keys: Key[],
  ) {
    field(
      key,
      () => read().join(":"),
      (value) => {
        const [column, direction] = value.split(":");
        const match = keys.find((k) => String(k) === column);
        if (match !== undefined && ["1", "-1"].includes(direction))
          write([match, Number(direction)]);
      },
    );
  }
  function sortKeys<Key extends string>(attr: string) {
    return [...document.querySelectorAll("[" + attr + "]")].flatMap((el) => {
      const key = el.getAttribute(attr);
      return key ? [key as Key] : [];
    });
  }
  sort(
    "rateSort",
    () => modelSort,
    (v) => {
      modelSort = v;
    },
    sortKeys<keyof ModelRate>("data-model-sort"),
  );
  sort(
    "costSort",
    () => benchmarkSort,
    (v) => {
      benchmarkSort = v;
    },
    sortKeys<keyof BenchmarkCost>("data-bench-sort"),
  );
  sort(
    "allowanceSort",
    () => capSort,
    (v) => {
      capSort = v;
    },
    sortKeys<keyof CapacityRow>("data-sort"),
  );
  for (const [id, { plain }] of mobileTableStates) {
    if (!plain) continue;
    const key = id.replace(/Body$/, "");
    sort(
      key + "Sort",
      () => plain.sort,
      (v) => {
        plain.sort = v;
      },
      plain.config.columns,
    );
    if (plain.search) control(key + "Query", plain.search);
  }
  const mixRows = [...$("mixBody").rows].map((_, index) => index);
  for (const i of mixRows) {
    for (const [key, cls] of [
      ["model", "model-pick"],
      ["share", "mix-share"],
      ["input", "mix-input"],
      ["output", "mix-output-field"],
    ]) {
      // Presets replace the row elements.
      const input = () =>
        workspaceQuery<HTMLInputElement | HTMLSelectElement>(
          "." + cls,
          $("mixBody").rows[i],
        );
      field(
        key + (i + 1),
        () => input().value,
        (value) => {
          const el = input();
          if (
            el instanceof HTMLSelectElement &&
            !Array.from(el.options).some((o) => o.value === value)
          )
            return;
          const old = el.value;
          el.value = value;
          if (!el.validity.valid) el.value = old;
        },
      );
    }
  }
  const canonicalPlan = (name: string) =>
    Object.hasOwn(data.planAliases, name) ? data.planAliases[name] : name;
  const initialPlans = JSON.stringify(comparedPlans);
  // The first load restores only what the link names; later in-page
  // navigation also resets every value the new address leaves out.
  function apply(source: URLSearchParams, reset: boolean) {
    const params = new URLSearchParams(source);
    for (const key of [
      "plans",
      "planSearch",
      "capSearch",
      "compareSearch",
      "budgetQuery",
      "allowancePlan",
    ]) {
      if (!params.has(key)) continue;
      const values = params.getAll(key);
      params.delete(key);
      for (const value of values)
        params.append(
          key,
          key === "allowancePlan"
            ? value.split("|").map(canonicalPlan).join("|")
            : canonicalPlan(value),
        );
    }
    if (params.get("budgetProvider") === "X / Cursor")
      params.set("budgetProvider", "Grok");
    const oldBudget =
      ["budget", "deepseek"].includes(location.hash.slice(1)) ||
      params.get("view") === "workloads";
    for (const [oldKey, key] of [
      ["budgetQuery", "planSearch"],
      ["budgetHosted", "planCloud"],
    ]) {
      if (oldBudget && params.has(oldKey))
        params.set(key, params.get(oldKey) ?? "");
    }
    // Older links used the five categories that came before the current four.
    const oldCategory = params.get("planCategory");
    if (oldCategory === "Coding + personal agent") params.set("planAgent", "1");
    const renamedCategory: Record<string, string> = {
      "General + coding": "AI company subscriptions",
      "Coding + personal agent": "AI company subscriptions",
      "Coding agents": "Coding tools",
      "Coding models": "Model subscriptions",
      "API routing": "Pay-per-token APIs",
    };
    if (oldCategory && Object.hasOwn(renamedCategory, oldCategory))
      params.set("planCategory", renamedCategory[oldCategory]);
    // Older comparison links used API value divided by the monthly fee.
    if (params.get("x") === "multiple") params.set("x", "value");
    if (params.get("budgetMetric") === "multiple")
      params.set("budgetMetric", "value");
    if (params.get("metric") === "ratio") params.set("metric", "base");
    if (params.has("plans")) setComparedPlans(params.getAll("plans"));
    else if (reset) setComparedPlans(JSON.parse(initialPlans));
    for (const [key, f] of fields) {
      const value = params.get(key) ?? (reset ? f.initial : null);
      if (value !== null) f.write(value);
    }
    if (!params.has("highlights")) scoreHighlights = null;
    if (!params.has("point")) scoreSelection = "";
    if (!params.has("focus")) scoreFocus = "";
    share = Number($("useShare").value) / 100;
    usageIncludesResets = $("useTaskResets").checked;
    if (!params.has("benchmark"))
      $("plotBenchmark").value = broadestBenchmark(
        comparedPlans.map((name) => planByName.get(name)).filter(present),
        $("plotValue").value,
      );
    renderChart();
    renderDecide();
    renderBudgetExplorer();
    renderCapacity();
    renderModels();
    renderPlans();
    renderBenchmarkCosts();
    renderRepositoryRuns();
    renderCloud();
    renderMix();
    for (const state of mobileTableStates.values())
      if (state.plain) updatePlainGuideTable(state);
    if (params.has("picker")) {
      if (!$("planCompareDialog").open) $("planCompareDialog").showModal();
      renderComparePicker();
    }
  }
  apply(new URLSearchParams(location.search), false);
  function serialize() {
    const result = new URLSearchParams();
    for (const [key, f] of fields) {
      const value = String(f.read());
      if (value === f.initial && key !== "benchmark") continue;
      result.set(key, value);
    }
    if (JSON.stringify(comparedPlans) !== initialPlans) {
      for (const name of comparedPlans.length ? comparedPlans : [""])
        result.append("plans", name);
    }
    if ($("planCompareDialog").open) result.set("picker", "1");
    return result;
  }
  return { serialize, apply: (params: URLSearchParams) => apply(params, true) };
}
