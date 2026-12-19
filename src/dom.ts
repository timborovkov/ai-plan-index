// Element types for the shared HTML template. Every route uses the same workspace.
type WorkspaceElements = Record<"clearScoreHighlights", HTMLButtonElement> &
  Record<"scoreRank", HTMLSelectElement> &
  Record<"themeColor", HTMLMetaElement> &
  Record<"moreViews" | "scoreOptions", HTMLDetailsElement> &
  Record<
    | "copyPageLink"
    | "featuredStarter"
    | "featuredMidrange"
    | "featuredPremium"
    | "chooseFeatured"
    | "openPlanCompare"
    | "showScorePlot"
    | "showValues"
    | "scoreScenario"
    | "shareComparison"
    | "generalMix"
    | "kimiMix"
    | "budgetFiltersToggle"
    | "budgetReset"
    | "budgetDirection"
    | "openScenario"
    | "openDockPicker"
    | "compareStarter"
    | "compareMidrange"
    | "comparePremium"
    | "compareClear"
    | "decideMore",
    HTMLButtonElement
  > &
  Record<
    | "plotBenchmark"
    | "plotValue"
    | "plotScale"
    | "capType"
    | "modelRoute"
    | "repositoryBenchmark"
    | "boardPick"
    | "boardScale"
    | "planCategory"
    | "budgetProvider"
    | "budgetModel"
    | "budgetMetric"
    | "metricSelect"
    | "compareSort"
    | "decideBenchmark"
    | "decideWork"
    | "decideSort"
    | "decideKind",
    HTMLSelectElement
  > &
  Record<
    | "allowEffortEstimates"
    | "showLevels"
    | "capSearch"
    | "capCloud"
    | "capCurrent"
    | "modelSearch"
    | "benchmarkSearch"
    | "cacheMix"
    | "budgetMix"
    | "cloudSearch"
    | "planSearch"
    | "budgetMax"
    | "planCloud"
    | "planAgent"
    | "budgetPublished"
    | "compareSearch"
    | "compareHosted"
    | "useShare"
    | "useTaskResets"
    | "decideBudget"
    | "decidePriority"
    | "boardLevels",
    HTMLInputElement
  > &
  Record<
    | "capacityBody"
    | "creditBody"
    | "overviewBody"
    | "modelBody"
    | "benchmarkBody"
    | "benchBody"
    | "repositoryBody"
    | "mixBody"
    | "planBody"
    | "budgetExplorerRows",
    HTMLTableSectionElement
  > &
  Record<"findHostedBudget", HTMLAnchorElement> &
  Record<"planCompareDialog" | "scenarioDialog", HTMLDialogElement>;
type WorkspaceElement<Id extends string> = Id extends keyof WorkspaceElements
  ? WorkspaceElements[Id]
  : HTMLElement;

function $<Id extends string>(id: Id): WorkspaceElement<Id> {
  const element = document.getElementById(id);
  if (!element) throw new Error("Missing workspace element #" + id);
  return element as WorkspaceElement<Id>;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function positive(value: unknown): value is number {
  return typeof value === "number" && value > 0;
}

function present<T>(value: T): value is NonNullable<T> {
  return value != null;
}

function eventElement(event: Event): Element | null {
  return event.target instanceof Element ? event.target : null;
}

function labeledElement<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  text: string,
  className = "",
) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function evidenceAnchor(
  url: string | undefined,
  label: string,
  className = "",
) {
  if (!url?.startsWith("https://")) return null;
  const anchor = labeledElement("a", label, className);
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

function required<T>(value: T | null | undefined, message: string): T {
  if (value == null) throw new Error(message);
  return value;
}

function workspaceQuery<T extends Element>(
  selector: string,
  root: ParentNode = document,
): T {
  return required(
    root.querySelector<T>(selector),
    "Missing workspace element " + selector,
  );
}
