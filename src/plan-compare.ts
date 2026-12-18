const planByName = new Map(data.catalog.map((plan) => [plan.name, plan]));
const {
  starter: starterComparison,
  midrange: midrangeComparison,
  premium: premiumComparison,
} = data.comparisons;
const selectionLimit = 6;
let comparedPlans = premiumComparison.filter((name) => planByName.has(name));
let comparePickerOrigin: HTMLElement | null;
let comparisonRenderPending = false;
interface Window {
  onGuideSelectionChange?: () => void;
}
const compareFields = [
  ["Cloud agent", "hosted"],
  ["Use in other tools", "portable"],
  ["Limits & overage", "limits"],
  ["Model restrictions", "modelLimits"],
  ["Separate API billing", "api"],
  ["Included extras", "benefits"],
] as const;

function planPrice(plan: Plan) {
  if (plan.metered) return "Pay as you go";
  if (plan.price === null) return "Check price";
  return plan.price === 0
    ? "Free"
    : money(plan.price) + (plan.billingUnit === "seat" ? "/seat/mo" : "/mo");
}
function planNameLink(name: string, fallback?: string | null) {
  return (
    link(planByName.get(name)?.src || fallback, name, "plan-name-link") ||
    esc(name)
  );
}
function modelKey(name: string) {
  let key = modelKeyCache.get(name);
  if (key === undefined) {
    key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    modelKeyCache.set(name, key);
  }
  return key;
}
function modelNameLink(
  name: string,
  slug: string | null = data.openRouterSlugs[modelKey(name)],
) {
  const exact = slug ? "https://openrouter.ai/" + slug : null;
  const title =
    '<b class="record-primary">' +
    (exact ? link(exact, name) : esc(name)) +
    "</b>";
  return (
    title +
    (exact ? "" : link("https://openrouter.ai/models", "OpenRouter directory"))
  );
}

function compareSourceLinks(sources?: PlanFeature["sources"]) {
  const links = (sources || [])
    .map(([label, url]) => link(url, label))
    .filter(Boolean);
  return links.length
    ? '<div class="compare-sources">' + links.join("") + "</div>"
    : "";
}

function fallbackHosted(plan: Plan): PlanFeature | null {
  if (plan.metered || plan.cloud === "API only")
    return {
      label: "Bring a host or run locally",
      detail:
        "Usage through the model API is billed independently of the cost of running an agent.",
      sources: [["API pricing", plan.src]],
    };
  if (plan.cloud === "Hosted" || plan.cloud === "Verify")
    return {
      label:
        plan.cloud === "Hosted"
          ? "Hosted feature listed"
          : "Check account access",
      detail: "Confirm which usage and compute charges the plan covers.",
      sources: [["Feature details", plan.feature || plan.src]],
    };
  return null;
}

function fallbackPortable(plan: Plan): PlanFeature | null {
  if (plan.metered || plan.cloud === "API only")
    return {
      label: "Compatible API clients",
      detail: "Configure a key from the provider’s API account.",
      sources: [["Provider terms", plan.src]],
    };
  return null;
}

function fallbackApi(plan: Plan): PlanFeature | null {
  if (plan.metered)
    return {
      label: "Metered API usage",
      detail: "Token or request charges apply as you go.",
      sources: [["API pricing", plan.src]],
    };
  const grant = data.credits.find(
    (row) => row.plan === plan.name && row.kind === "Direct API",
  );
  if (grant)
    return {
      label: money(grant.value) + " in separate API credits",
      detail: grant.method,
      sources: [["Credit terms", grant.source]],
    };
  return null;
}

function comparisonFeatures(plan: Plan) {
  const features = data.planInclusions[plan.name] || {};
  return {
    hosted: features.hosted || fallbackHosted(plan),
    portable: features.portable || fallbackPortable(plan),
    api: features.api || fallbackApi(plan),
    limits: features.limits,
    modelLimits: features.modelLimits,
    overage: features.overage,
    notes: features.notes,
    benefits: features.benefits,
  };
}

function modelRestrictionCell(fact?: PlanFeature | null) {
  const text = "See provider model limits";
  if (!fact) return '<span class="compare-unknown">' + esc(text) + "</span>";
  return (
    '<span class="compare-unknown" tabindex="0" title="' +
    esc(fact.label) +
    '" aria-label="' +
    esc(fact.label) +
    '">' +
    esc(text) +
    "</span>"
  );
}

function selectedPlanTradeoffs(plan: Plan) {
  const features = comparisonFeatures(plan);
  const rows = (
    [
      ["Limits", "limits"],
      ["Cloud agent", "hosted"],
      ["Other tools", "portable"],
    ] as const
  )
    .map(([title, key]) => {
      const fact = features[key];
      const extra = key === "limits" ? features.overage?.label : null;
      return (
        "<div><dt>" +
        esc(title) +
        "</dt><dd>" +
        esc(fact?.label || "See plan terms") +
        (extra ? "<small>" + esc(extra) + "</small>" : "") +
        "</dd></div>"
      );
    })
    .join("");
  return (
    '<dl class="selected-tradeoffs" aria-label="Selected plan limits and access">' +
    rows +
    "</dl>"
  );
}

function highlightComparedPlan(name: string | null) {
  const index = comparedPlans.indexOf(name ?? "") + 1;
  for (const row of $("planCompareGrid").querySelectorAll(
    ".comparison-table tr",
  )) {
    Array.from(row.children).forEach((cell, i) => {
      cell.classList.toggle("selected-plan-column", index > 0 && i === index);
    });
  }
}

function allowanceExamples(plan: Plan) {
  const matches = planAllowanceRows(plan.name).filter((row) =>
    positive(row.high),
  );
  if (!matches.length) return "";
  const rank = (row: CapacityRow) =>
    row.category === "published"
      ? 0
      : row.historicalSnapshot
        ? 3
        : row.category === "observed"
          ? 1
          : 2;
  const unique = new Map<string, CapacityRow>();
  for (const row of matches.sort((a, b) => rank(a) - rank(b))) {
    if (!unique.has(row.model)) unique.set(row.model, row);
  }
  const sample = [...unique.values()]
    .slice(0, 2)
    .map((row) => {
      const value = shownRange(row.low, row.high, "money");
      const label = row.historicalSnapshot
        ? row.basis + " · Historical snapshot"
        : row.basis;
      return (
        "<li><b>" +
        esc(value) +
        "</b> <span>" +
        esc(row.model) +
        "</span><small>" +
        withLinks(esc(label), link(row.source, "Evidence")) +
        "</small></li>"
      );
    })
    .join("");
  return (
    '<div class="compare-profile-fact"><h4>API value examples</h4><ul class="compare-values">' +
    sample +
    "</ul>" +
    '<a href="#allowances" data-plan-allowances="' +
    esc(plan.name) +
    '">All allowance evidence</a></div>'
  );
}

function profileFact(
  title: string,
  feature?:
    | (Omit<PlanFeature, "sources"> & { sources?: PlanFeature["sources"] })
    | null,
) {
  if (!feature) return "";
  return (
    '<div class="compare-profile-fact"><h4>' +
    esc(title) +
    "</h4><b>" +
    esc(feature.label) +
    "</b>" +
    (feature.detail ? "<p>" + esc(feature.detail) + "</p>" : "") +
    compareSourceLinks(feature.sources) +
    "</div>"
  );
}

function comparePlanProfile(
  plan: Plan,
  features: ReturnType<typeof comparisonFeatures>,
) {
  const sources: PlanFeature["sources"] = [["Plan terms", plan.src]];
  if (plan.feature && plan.feature !== plan.src)
    sources.push(["Feature details", plan.feature]);
  if (plan.checkout) sources.push(["Open checkout", plan.checkout]);
  const models = profileFact("Models", {
    label: plan.models || "Check current model access",
    detail: features.limits ? "" : plan.usage,
  });
  const details = compareFields
    .map(([title, key]) =>
      profileFact(key === "limits" ? "Usage limits" : title, features[key]),
    )
    .join("");
  return (
    '<article class="compare-profile-plan"><h3>' +
    esc(plan.name) +
    "</h3>" +
    models +
    details +
    profileFact("After the limit", features.overage) +
    allowanceExamples(plan) +
    profileFact("Eligibility and terms", features.notes) +
    (plan.auditNote ? "<p>" + esc(plan.auditNote) + "</p>" : "") +
    compareSourceLinks(sources) +
    "</article>"
  );
}

function visibleCompareFields(
  features: ReturnType<typeof comparisonFeatures>[],
) {
  return compareFields.filter(
    ([, key]) =>
      !["benefits", "modelLimits"].includes(key) ||
      features.some((fact) => fact[key]),
  );
}

function updateComparisonScrollHint() {
  const scroll = $("planCompareGrid").querySelector(".comparison-scroll");
  $("comparisonScrollHint").hidden =
    !scroll || scroll.scrollWidth <= scroll.clientWidth;
}
new ResizeObserver(updateComparisonScrollHint).observe($("planCompareGrid"));

function renderPlanComparison() {
  const plans = comparedPlans
    .map((name) => planByName.get(name))
    .filter(present);
  const sheet = $("planCompareGrid");
  $("comparePlanCount").textContent =
    plans.length + " of " + selectionLimit + " selected";
  sheet.style.setProperty("--plans", String(Math.max(1, plans.length)));
  sheet.dataset.count = String(plans.length);
  if (!plans.length) {
    sheet.innerHTML =
      '<p class="plan-compare-empty">Choose plans to compare their prices, billing, and access.</p>';
    updateComparisonScrollHint();
    return;
  }
  const features = plans.map(comparisonFeatures);
  const heads = plans
    .map(
      (plan) =>
        '<th scope="col" class="compare-plan-head"><h3 class="record-primary">' +
        providerMark(plan.name) +
        planNameLink(plan.name) +
        '</h3><span class="comparison-plan-price">' +
        esc(planPrice(plan)) +
        "</span></th>",
    )
    .join("");
  const rows = visibleCompareFields(features)
    .map(([title, key]) => {
      const cells = features
        .map((feature, index) => {
          const fact = feature[key];
          const extra =
            key === "limits"
              ? features[index].overage?.label
              : key === "portable"
                ? fact?.summary
                : null;
          const label =
            (key === "modelLimits"
              ? modelRestrictionCell(fact)
              : fact
                ? '<b class="compare-fact-label">' + esc(fact.label) + "</b>"
                : '<span class="compare-unknown">' +
                  (key === "api"
                    ? "Check API terms"
                    : key === "benefits"
                      ? "—"
                      : "See plan terms") +
                  "</span>") +
            (extra
              ? '<small class="compare-overage">' + esc(extra) + "</small>"
              : "");
          return '<td class="compare-cell">' + label + "</td>";
        })
        .join("");
      return (
        '<tr class="compare-row"><th scope="row">' +
        esc(title) +
        "</th>" +
        cells +
        "</tr>"
      );
    })
    .join("");
  const profiles =
    '<details class="compare-profile"><summary>Plan details &amp; evidence</summary><div class="compare-profile-plans">' +
    plans
      .map((plan, index) => comparePlanProfile(plan, features[index]))
      .join("") +
    "</div></details>";
  sheet.innerHTML =
    '<div class="comparison-scroll" tabindex="0" role="region" aria-label="Plan features, scroll horizontally for more plans" aria-describedby="comparisonScrollHint"><table class="comparison-table"><caption class="sr">Plan features and limits</caption><thead><tr><th scope="col">Feature</th>' +
    heads +
    "</tr></thead><tbody>" +
    rows +
    "</tbody></table></div>" +
    profiles;
  updateComparisonScrollHint();
}

function renderSelectedPlans() {
  for (const [id, preset] of [
    ["featuredStarter", starterComparison],
    ["featuredMidrange", midrangeComparison],
    ["featuredPremium", premiumComparison],
  ] as const) {
    $(id).setAttribute(
      "aria-pressed",
      String(
        preset.length === comparedPlans.length && preset.every(isComparedPlan),
      ),
    );
  }
  $("selectedPlans").innerHTML =
    comparedPlans
      .map(
        (name) =>
          '<span class="selected-plan-chip">' +
          providerMark(name) +
          '<span class="selected-plan-name">' +
          esc(name) +
          '</span><button type="button" class="selected-plan-remove" data-remove-selected-plan="' +
          esc(name) +
          '" aria-label="Remove ' +
          esc(name) +
          '"><span aria-hidden="true">×</span></button></span>',
      )
      .join("") || '<span class="selected-plan-empty">No plans selected</span>';
}

function renderPickerPlan(plan: Plan, atLimit: boolean) {
  return (
    '<label class="pick"><input type="checkbox" data-compare-pick="' +
    esc(plan.name) +
    '"' +
    (atLimit ? " disabled" : "") +
    ">" +
    '<span class="picker-identity">' +
    providerMark(plan.name) +
    "<span><b>" +
    esc(plan.name) +
    "</b><small>" +
    esc(plan.audience || plan.cat) +
    "</small></span></span>" +
    "<span>" +
    esc(planPrice(plan)) +
    "</span></label>"
  );
}

function matchesPlanSearch(plan: Plan, query: string) {
  if (!query.trim()) return true;
  const tools = data.planInclusions[plan.name]?.portable;
  const workloads = planAllowanceRows(plan.name).filter(
    (row) => !row.historicalSnapshot,
  );
  const fields = [
    plan.name,
    plan.cat,
    plan.personalAgent,
    plan.models,
    plan.usage,
    plan.extras,
    tools?.label,
    tools?.detail,
    ...workloads.flatMap((row) => [row.provider, row.model, row.workloadModel]),
  ];
  return includes(query, ...fields);
}

function renderComparePicker() {
  const query = $("compareSearch").value;
  const hostedOnly = $("compareHosted").checked;
  const order = $("compareSort").value;
  const available = data.catalog.filter((plan) => {
    if (isComparedPlan(plan.name)) return false;
    return (
      matchesPlanSearch(plan, query) &&
      (!hostedOnly || plan.cloud === "Hosted" || plan.cloud === "Verify")
    );
  });
  const sort: Sort<"name" | "price"> =
    order === "name" ? ["name", 1] : ["price", order === "low" ? 1 : -1];
  const plans = rankSearch(
    sortRows(available, sort, (plan, key) =>
      key === "price" && plan.metered ? null : plan[key],
    ),
    query,
    (plan) => [plan.name],
  );
  const atLimit = comparedPlans.length >= selectionLimit;
  $("comparePickerStatus").textContent =
    comparedPlans.length +
    " of " +
    selectionLimit +
    " selected" +
    (atLimit ? " · Remove one to add another." : "");
  $("compareSelectedList").innerHTML = comparedPlans
    .map(
      (name) =>
        '<button type="button" class="compare-selection picker-chip" data-picker-remove="' +
        esc(name) +
        '" aria-label="Remove ' +
        esc(name) +
        '">' +
        providerMark(name) +
        " " +
        esc(name) +
        ' <span aria-hidden="true">×</span></button>',
    )
    .join("");
  $("comparePickerRows").innerHTML = plans.length
    ? '<h3 class="compare-pick-group">Available plans</h3>' +
      plans.map((plan) => renderPickerPlan(plan, atLimit)).join("")
    : '<p class="empty">No other plans match the filters.</p>';
}

function comparisonPickerTrigger() {
  return $("openPlanCompare").getClientRects().length
    ? $("openPlanCompare")
    : $("openDockPicker");
}

function isComparedPlan(name: string) {
  return comparedPlans.includes(name);
}

function setComparedPlans(names: string[]) {
  const next = distinct(names)
    .filter((name) => planByName.has(name))
    .slice(0, selectionLimit);
  if (
    next.length === comparedPlans.length &&
    next.every((name, index) => name === comparedPlans[index])
  )
    return false;
  comparedPlans = next;
  renderSelectedPlans();
  if ($("planCompareDialog").open) {
    comparisonRenderPending = true;
    renderComparePicker();
    return true;
  }
  renderComparedPlans();
  return true;
}

function renderComparedPlans() {
  comparisonRenderPending = false;
  renderPlanComparison();
  syncChartWithPlans(comparedPlans);
  window.onGuideSelectionChange?.();
}

function toggleComparedPlan(name: string) {
  if (isComparedPlan(name))
    return setComparedPlans(
      comparedPlans.filter((selected) => selected !== name),
    );
  return (
    planByName.has(name) &&
    comparedPlans.length < selectionLimit &&
    setComparedPlans([...comparedPlans, name])
  );
}

function openComparePicker(query = "") {
  const dialog = $("planCompareDialog");
  if (!dialog.open)
    comparePickerOrigin =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  $("compareSearch").value = query;
  $("compareHosted").checked = false;
  renderComparePicker();
  if (!dialog.open) dialog.showModal();
  if (window.innerWidth > 680) $("compareSearch").focus();
}

$("chooseFeatured").addEventListener("click", () => openComparePicker());
$("openPlanCompare").addEventListener("click", () => openComparePicker());
$("compareSearch").addEventListener("input", renderComparePicker);
$("compareHosted").addEventListener("change", renderComparePicker);
$("compareSort").addEventListener("change", renderComparePicker);
$("compareStarter").addEventListener("click", () =>
  setComparedPlans(starterComparison),
);
$("featuredStarter").addEventListener("click", () =>
  setComparedPlans(starterComparison),
);
$("comparePremium").addEventListener("click", () =>
  setComparedPlans(premiumComparison),
);
$("compareMidrange").addEventListener("click", () =>
  setComparedPlans(midrangeComparison),
);
$("featuredMidrange").addEventListener("click", () =>
  setComparedPlans(midrangeComparison),
);
$("featuredPremium").addEventListener("click", () =>
  setComparedPlans(premiumComparison),
);
$("compareClear").addEventListener("click", () => setComparedPlans([]));
$("planCompareDialog").addEventListener("close", () => {
  if (comparisonRenderPending) {
    renderComparedPlans();
    syncGuideURL();
  }
  const origin = comparePickerOrigin;
  comparePickerOrigin = null;
  if (origin?.isConnected) origin.focus({ preventScroll: true });
  else comparisonPickerTrigger().focus({ preventScroll: true });
});
$("selectedPlans").addEventListener("click", (event) => {
  const action = eventElement(event)?.closest<HTMLElement>(
    "[data-remove-selected-plan]",
  );
  if (!action) return;
  const name = action.dataset.removeSelectedPlan;
  if (!name) return;
  const index = comparedPlans.indexOf(name);
  if (index < 0 || !toggleComparedPlan(name)) return;
  const remaining = $("selectedPlans").querySelectorAll<HTMLElement>(
    "[data-remove-selected-plan]",
  );
  (
    remaining[Math.min(index, remaining.length - 1)] ||
    comparisonPickerTrigger()
  ).focus({ preventScroll: true });
});
$("compareSelectedList").addEventListener("click", (event) => {
  const action = eventElement(event)?.closest<HTMLElement>(
    "[data-picker-remove]",
  );
  if (!action) return;
  if (action.dataset.pickerRemove)
    toggleComparedPlan(action.dataset.pickerRemove);
  $("compareSearch").focus({ preventScroll: true });
});
$("comparePickerRows").addEventListener("change", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const name = input.dataset.comparePick;
  if (!name) return;
  const next = input.checked
    ? [...comparedPlans, name]
    : comparedPlans.filter((selected) => selected !== name);
  setComparedPlans(next);
  const sameInput = Array.from(
    $("comparePickerRows").querySelectorAll<HTMLElement>("[data-compare-pick]"),
  ).find((input) => input.dataset.comparePick === name);
  (sameInput || $("compareSearch")).focus({ preventScroll: true });
});
$("planCompareGrid").addEventListener("click", (event) => {
  const action = eventElement(event)?.closest<HTMLElement>(
    "[data-plan-allowances]",
  );
  if (!action) return;
  const plan = action.dataset.planAllowances;
  if (!plan) return;
  $("capSearch").value = plan;
  capacityPlanFilter = [plan];
  $("capCurrent").checked = false;
  $("capCloud").checked = false;
  $("capType").value = "";
  renderCapacity();
});
renderSelectedPlans();
renderPlanComparison();
