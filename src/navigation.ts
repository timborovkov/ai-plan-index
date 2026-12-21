const guideWorkspace = workspaceQuery<HTMLElement>(".workspace-columns");
const guidePanes = new Map(
  Array.from(
    document.querySelectorAll<HTMLElement>(".workspace-pane"),
    (pane) => [pane.id, pane],
  ),
);
const guideNavLinks = document.querySelectorAll<HTMLAnchorElement>(
  ".section-tabs a, #moreViews nav a",
);
const guideMore = $("moreViews");
const guideMoreLabel = $("moreLabel");
const guideModelTabs = $("modelViews");
const guideModelPanels = new Map(
  Array.from(guideModelTabs.querySelectorAll("[aria-controls]"), (button) => [
    button.getAttribute("aria-controls") ?? "",
    button,
  ]),
);
const guideDesktop = window.matchMedia("(min-width: 1100px)");
const guideRail = $("chartRail");
const guideChart = $("usage-chart");
let guideView = "decide";

function showGuideModelPanel(panelId: string) {
  if (panelId === "overviewPanel") renderModelOverview();
  if (panelId === "boardPanel") renderBoard();
  for (const [id, button] of guideModelPanels) {
    if (id === panelId) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    $(id).hidden = id !== panelId;
  }
}

function showComparisonFigure(name: string) {
  $("comparisonSpread").dataset.figure = name;
  $("showValues").setAttribute("aria-pressed", String(name === "values"));
  $("showScorePlot").setAttribute("aria-pressed", String(name === "score"));
  if (name === "score") positionScoreLabels();
}
$("showValues").addEventListener("click", () => showComparisonFigure("values"));
$("showScorePlot").addEventListener("click", () =>
  showComparisonFigure("score"),
);
new IntersectionObserver(([entry]) => {
  document
    .querySelector(".comparison-dock")
    ?.classList.toggle("intro-visible", entry.isIntersecting);
}).observe(workspaceQuery(".intro-tools"));

function placeGuideChart() {
  const featured = guideView === "compare";
  // The subscription list carries its own usage bars, so it takes the full width.
  const floating =
    (guideView === "allowances" ||
      (guideView === "plans" && $("planCatalog").hidden)) &&
    guideDesktop.matches;
  const destination = featured ? $("featuredChart") : guideRail;
  if (guideChart.parentElement !== destination) destination.append(guideChart);
  guideWorkspace.dataset.chartFloating = String(floating);
  guideRail.hidden = !floating;
}

function showGuideRoute(hash = "", navigate = false) {
  if (hash === "deepseek") {
    $("planSearch").value = "DeepSeek";
    $("budgetProvider").value = "";
    updateBudgetModels();
    $("budgetModel").value = "";
    hash = "workloadRankings";
    queueMicrotask(renderBudgetExplorer);
  }
  const rankings = hash === "workloadRankings" || hash === "budget";
  const chartRoute = hash === "usage-chart";
  const modelPanel = guideModelPanels.has(hash);
  const previous = guideView;
  const oldFocus = document.activeElement;
  const focusWasInMenu = guideMore.open && guideMore.contains(oldFocus);
  guideView = rankings
    ? "plans"
    : modelPanel
      ? "rates"
      : guidePanes.has(hash)
        ? hash
        : "decide";
  document.documentElement.dataset.section =
    guideView === "rates" ? "models" : guideView;
  for (const [id, pane] of guidePanes) pane.hidden = id !== guideView;
  $("guideIntro").hidden = guideView !== "compare";
  for (const anchor of guideNavLinks) {
    if ((anchor.dataset.route || anchor.hash.slice(1)) === guideView)
      anchor.setAttribute("aria-current", "page");
    else anchor.removeAttribute("aria-current");
  }
  guideMore.dataset.current = String(
    Boolean(guideMore.querySelector('[aria-current="page"]')),
  );
  guideMore.open = false;
  if (modelPanel || hash === "rates")
    showGuideModelPanel(modelPanel ? hash : "overviewPanel");
  if (guideView === "plans") {
    $("planCatalog").hidden = rankings;
    $("workloadRankings").hidden = !rankings;
    for (const anchor of $("planViews").querySelectorAll("a")) {
      if (
        anchor.getAttribute("aria-controls") ===
        (rankings ? "workloadRankings" : "planCatalog")
      )
        anchor.setAttribute("aria-current", "page");
      else anchor.removeAttribute("aria-current");
    }
  }
  renderShownSections();
  placeGuideChart();
  if (chartRoute) {
    showComparisonFigure("values");
    requestAnimationFrame(() => {
      guideChart.scrollIntoView({ block: "start" });
      $("chartHeading").focus({ preventScroll: true });
    });
  } else if (navigate || previous !== guideView) {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (
      focusWasInMenu ||
      (previous !== guideView && guidePanes.get(previous)?.contains(oldFocus))
    ) {
      const heading = guidePanes
        .get(guideView)
        ?.querySelector<HTMLElement>("h1,h2");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && guideMore.open) {
    event.preventDefault();
    guideMore.open = false;
    guideMoreLabel.focus();
  }
});
guideDesktop.addEventListener("change", placeGuideChart);
const offline = location.protocol === "file:";
const modelViews: Record<string, string> = {
  overviewPanel: "overview",
  boardPanel: "benchmarks",
  tokenPanel: "rates",
  benchmarkPanel: "costs",
  terminalPanel: "terminal",
  repositoryPanel: "repository",
};
const siteRoot = new URL(
  document.documentElement.dataset.root || "./",
  location.href,
);
let serializeGuide: (() => URLSearchParams) | undefined;
let applyGuideState: ((params: URLSearchParams) => void) | undefined;
// The page that loaded names its own section; addresses pushed later add one.
const initialSection = document.documentElement.dataset.section || "decide";
// The section named by the address, or the loaded page's own section.
function currentSection() {
  const path = location.pathname.startsWith(siteRoot.pathname)
    ? location.pathname.slice(siteRoot.pathname.length)
    : "";
  const section = path.split("/")[0];
  return Object.hasOwn(routeTitles, section) ? section : initialSection;
}

function routeURL(route: string, params: URLSearchParams) {
  const modelPanel = guideModelPanels.has(route);
  const section =
    route === "workloadRankings"
      ? "plans"
      : modelPanel || route === "rates"
        ? "models"
        : route === "usage-chart"
          ? "compare"
          : route;
  const url = offline
    ? new URL(location.href)
    : new URL(section + "/", siteRoot);
  url.search = params.toString();
  url.searchParams.delete("view");
  if (route === "workloadRankings") url.searchParams.set("view", "workloads");
  if (section === "models") {
    const view = modelViews[route] || "overview";
    if (view !== "overview" || legacyRateView(params))
      url.searchParams.set("view", view);
  }
  url.hash = offline ? route : route === "usage-chart" ? "usage-chart" : "";
  return url;
}
function legacyRateView(params: URLSearchParams) {
  return ["modelSearch", "modelRoute", "rateSort", "exactModel"].some((key) =>
    params.has(key),
  );
}
function activeRoute() {
  if (offline) return location.hash.slice(1) || "decide";
  if (location.hash === "#usage-chart") return "usage-chart";
  const section = currentSection();
  if (
    section === "plans" &&
    new URLSearchParams(location.search).get("view") === "workloads"
  )
    return "workloadRankings";
  if (section !== "models") return section;
  const params = new URLSearchParams(location.search);
  const view = params.get("view");
  return (
    Object.keys(modelViews).find((id) => modelViews[id] === view) ||
    (legacyRateView(params) ? "tokenPanel" : "overviewPanel")
  );
}
function syncGuideURL() {
  if (!serializeGuide) return;
  const params = serializeGuide();
  if (!offline) {
    const url = routeURL(activeRoute(), params);
    if (location.href !== url.href) history.replaceState(null, "", url);
  }
  // Many links share a route and its overrides; build each address once.
  const targets = new Map<string, string>();
  for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
    'a[data-route],a[href^="#"]',
  )) {
    const route = anchor.dataset.route || anchor.hash.slice(1);
    if (
      !guidePanes.has(route) &&
      !guideModelPanels.has(route) &&
      route !== "usage-chart" &&
      route !== "workloadRankings"
    )
      continue;
    anchor.dataset.route = route;
    const key = [
      route,
      anchor.id === "findHostedBudget",
      anchor.dataset.budgetRates,
      anchor.dataset.modelPlan,
      anchor.dataset.planAllowances,
    ].join("\u0000");
    let href = targets.get(key);
    if (href === undefined) {
      href = guideLinkTarget(anchor, route, params);
      targets.set(key, href);
    }
    if (anchor.getAttribute("href") !== href) anchor.setAttribute("href", href);
  }
}
function guideLinkTarget(
  anchor: HTMLAnchorElement,
  route: string,
  params: URLSearchParams,
) {
  const target = routeURL(route, params);
  if (anchor.dataset.budgetRates) {
    target.searchParams.set("modelSearch", anchor.dataset.budgetRates);
    for (const key of ["exactModel", "modelRoute"])
      target.searchParams.delete(key);
  }
  if (anchor.dataset.modelPlan) {
    target.searchParams.set("planSearch", anchor.dataset.modelPlan);
    for (const key of ["planCategory", "planCloud", "planAgent", "budgetMax"])
      target.searchParams.delete(key);
  }
  if (anchor.dataset.planAllowances) {
    target.searchParams.set("capSearch", anchor.dataset.planAllowances);
    target.searchParams.set("capCurrent", "0");
    target.searchParams.set("allowancePlan", anchor.dataset.planAllowances);
    for (const key of ["capCloud", "capType"]) target.searchParams.delete(key);
  }
  if (anchor.id === "findHostedBudget") {
    for (const key of [
      "planSearch",
      "planCategory",
      "planAgent",
      "budgetProvider",
      "budgetModel",
      "budgetPublished",
    ])
      target.searchParams.delete(key);
    target.searchParams.set("budgetMax", "");
    target.searchParams.set("planCloud", "1");
  }
  return target.href;
}
// Query parameters that hold state rather than choose a subview.
function stateKey(params: URLSearchParams) {
  const copy = new URLSearchParams(params);
  copy.delete("view");
  copy.sort();
  return copy.toString();
}
// Sections share one document, so moving between them only swaps the visible
// pane. The data, the rendered sections and every selection stay in memory.
function restoreGuideAddress() {
  const params = new URLSearchParams(location.search);
  if (serializeGuide && stateKey(params) !== stateKey(serializeGuide()))
    applyGuideState?.(params);
  showGuideRoute(activeRoute(), true);
  describeGuideSection();
}
function navigateGuide(url: URL) {
  if (url.href === location.href) {
    showGuideRoute(activeRoute(), true);
    return;
  }
  history.pushState(null, "", url);
  restoreGuideAddress();
  syncGuideURL();
  const analytics = window as Window & { gtag?: (...args: unknown[]) => void };
  analytics.gtag?.("event", "page_view", {
    page_location:
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
      location.href,
    page_title: document.title,
  });
}
// Keep the title, description and canonical address in step with the section.
function describeGuideSection() {
  const section = currentSection();
  const [title, description] = routeTitles[section];
  const fullTitle = title + " | Tim’s AI Plan Index";
  document.title = fullTitle;
  const canonical = new URL(section + "/", siteRoot.href).href;
  for (const [selector, attribute, value] of [
    ['link[rel="canonical"]', "href", canonical],
    ['meta[property="og:url"]', "content", canonical],
    ['meta[property="og:title"]', "content", fullTitle],
    ['meta[name="twitter:title"]', "content", fullTitle],
    ['meta[name="description"]', "content", description],
    ['meta[property="og:description"]', "content", description],
    ['meta[name="twitter:description"]', "content", description],
  ])
    document.querySelector(selector)?.setAttribute(attribute, value);
}
// In-page moves between sections keep the current selections in the address.
function openGuideRoute(route: string) {
  if (offline) {
    history.pushState(null, "", "#" + route);
    showGuideRoute(route, true);
    return;
  }
  navigateGuide(
    routeURL(route, serializeGuide ? serializeGuide() : new URLSearchParams()),
  );
}
function startGuide() {
  const legacy = location.hash.slice(1);
  const shared = setupSharedState();
  serializeGuide = shared.serialize;
  applyGuideState = shared.apply;
  if (
    !offline &&
    (guidePanes.has(legacy) ||
      guideModelPanels.has(legacy) ||
      ["budget", "deepseek", "workloadRankings"].includes(legacy))
  ) {
    const params = serializeGuide();
    if (legacy === "deepseek") params.set("planSearch", "DeepSeek");
    location.replace(
      routeURL(
        ["budget", "deepseek"].includes(legacy) ? "workloadRankings" : legacy,
        params,
      ),
    );
    return;
  }
  showGuideRoute(activeRoute());
  syncGuideURL();
  const copy = $("copyPageLink");
  copy.hidden = offline;
  copy.addEventListener("click", async () => {
    syncGuideURL();
    try {
      await navigator.clipboard.writeText(location.href);
      copy.textContent = "Link copied";
    } catch {
      window.prompt("Copy this link", location.href);
    }
  });
  guideMore.addEventListener("toggle", () => {
    if (!guideMore.open) copy.textContent = "Copy page link";
  });
  for (const type of ["input", "change", "click"])
    document.addEventListener(type, syncGuideURL);
  document.addEventListener("close", syncGuideURL, true);
  document.addEventListener("click", (event) => {
    const anchor = eventElement(event)?.closest<HTMLElement>("a[data-route]");
    if (!anchor && guideMore.open && !guideMore.contains(eventElement(event)))
      guideMore.open = false;
    if (
      !anchor ||
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (offline) {
      if (anchor.dataset.modelPlan) return;
      event.preventDefault();
      history.pushState(null, "", "#" + anchor.dataset.route);
      showGuideRoute(anchor.dataset.route, true);
      return;
    }
    if (!(anchor instanceof HTMLAnchorElement) || anchor.target) return;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    navigateGuide(url);
  });
  window.addEventListener("hashchange", () =>
    showGuideRoute(activeRoute(), true),
  );
  if (!offline) window.addEventListener("popstate", restoreGuideAddress);
}

$("shareComparison").addEventListener("click", async () => {
  syncGuideURL();
  try {
    await navigator.clipboard.writeText(location.href);
    // Change only the label so the icon survives, and flag the button so the
    // confirmation shows even where the label is normally hidden.
    const share = $("shareComparison");
    workspaceQuery(".share-label", share).textContent = "Link copied ✓";
    share.dataset.copied = "true";
  } catch {
    window.prompt("Copy this comparison link", location.href);
  }
});

// Assumptions are a popover: dismiss without changing the comparison layout.
document.addEventListener("click", (event) => {
  const options = $("scoreOptions");
  if (options.open && !options.contains(eventElement(event)))
    options.open = false;
});
document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    $("scoreOptions").open &&
    !document.querySelector("dialog[open]")
  ) {
    $("scoreOptions").open = false;
    $("scoreOptions").querySelector("summary")?.focus();
  }
});
