import { writeFile } from "node:fs/promises";
import routes from "../src/routes.json" with { type: "json" };

export type Route = keyof typeof routes;
type ReadingRow = [name: string, detail: string, url: string];
type DiscoveryData = Awaited<ReturnType<typeof import("./data.ts").loadIndex>>;
const siteName = "Tim's AI Plan Index";
const author = {
  "@type": "Person",
  name: "Tim Borovkov",
  url: "https://timb.dev/",
};
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 5,
  minimumFractionDigits: 0,
});
const escapeHtml = (text: string) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export function discoveryPages(
  data: DiscoveryData,
): Record<Route, ReadingRow[]> {
  const plans = data.catalog.map(
    (p): ReadingRow => [
      p.name,
      money.format(p.price) +
        (p.billingUnit === "seat" ? " per seat/month" : " per month"),
      p.src,
    ],
  );
  return {
    decide: plans.filter(
      (_, index) => data.catalog[index].billingUnit !== "seat",
    ),
    compare: plans.filter(([name]) => data.comparisons.premium.includes(name)),
    plans,
    models: data.models
      .filter((row) => row.input != null && row.output != null)
      .map((m) => [
        m.name + " · " + m.effort,
        m.routeLabel +
          " · " +
          money.format(m.input ?? 0) +
          " input and " +
          money.format(m.output ?? 0) +
          " output per million tokens",
        m.rateSource,
      ]),
    allowances: data.capacity
      .filter(
        (r) =>
          !r.alternativeTo &&
          !r.historicalSnapshot &&
          !r.inactiveAsOf &&
          !r.metered &&
          r.low != null &&
          r.high != null,
      )
      .map((r) => [
        r.plan + " · " + r.model,
        money.format(r.low ?? 0) +
          (r.high !== r.low ? "–" + money.format(r.high ?? 0) : "") +
          " estimated monthly API value · " +
          r.basis,
        r.source,
      ]),
    cloud: data.cloud.map(([name, plans, , , billing, , docs]) => [
      name,
      plans + ". " + billing,
      docs,
    ]),
    workload: [
      [
        "Estimating an API bill",
        "Multiply uncached input, cached input and output tokens by their respective rates per million. Add those costs across the models in your workload.",
        "../models/",
      ],
    ],
    sources: data.methodology.map((m) => [
      m.title,
      m.text,
      m.links[0].url || data.sources[m.links[0].source ?? ""],
    ]),
  };
}

export function readingView(
  rows: ReadingRow[],
  section: Route,
  base: string,
  updated: string,
) {
  const [title, description] = routes[section];
  const entries = rows
    .map(
      ([name, detail, url]) =>
        '<li><a href="' +
        escapeHtml(url) +
        '">' +
        escapeHtml(name) +
        "</a> — " +
        escapeHtml(detail) +
        "</li>",
    )
    .join("\n");
  return (
    "<noscript><style>.workspace-columns,.guide-intro,.comparison-dock,.section-menu button,.theme-control{display:none!important}</style>" +
    "<article><h1>" +
    escapeHtml(title) +
    "</h1><p>" +
    escapeHtml(description) +
    "</p><p>Data as of " +
    updated +
    " · USD before tax</p><ul>" +
    entries +
    '</ul><p><a href="' +
    base +
    'sources/">Sources and assumptions</a> · <a href="' +
    base +
    'data.json">Download data (JSON)</a></p></article></noscript>'
  );
}

export function schema(section: Route, root: URL, updated: string) {
  const [name, description] = routes[section];
  const url = new URL(section + "/", root).href;
  const website = {
    "@type": "WebSite",
    "@id": root.href + "#website",
    url: root.href,
    name: siteName,
    author,
  };
  const page: Record<string, unknown> = {
    "@type": "WebPage",
    "@id": url + "#page",
    url,
    name,
    description,
    inLanguage: "en",
    dateModified: updated,
    author,
    isPartOf: { "@id": website["@id"] },
  };
  if (section === "plans")
    page.mainEntity = {
      "@type": "Dataset",
      name: "AI coding subscription plans and allowances",
      description,
      dateModified: updated,
      creator: author,
      distribution: {
        "@type": "DataDownload",
        encodingFormat: "application/json",
        contentUrl: new URL("data.json", root).href,
      },
    };
  return (
    '<script type="application/ld+json">' +
    JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [website, page],
    }).replaceAll("<", "\\u003c") +
    "</script>"
  );
}

export async function writeDiscovery(
  dist: URL,
  root: URL,
  data: DiscoveryData,
) {
  const url = (path: string) => new URL(path, root).href;
  const links = Object.entries(routes)
    .map(
      ([key, [label, description]]) =>
        "- [" + label + "](" + url(key + "/") + "): " + description,
    )
    .join("\n");
  const guide =
    "# " +
    siteName +
    "\n\n> Independent comparison by Tim Borovkov of AI coding subscriptions, included usage and coding benchmark results.\n\n" +
    "Data snapshot: " +
    data.updated +
    ". Prices are in USD before tax. Monthly subscription fees and API-equivalent usage estimates are separate measures. Check each estimate’s source, model and reasoning effort. Alternative workloads on the same plan share its allowance.\n\n" +
    "## Pages\n\n" +
    links +
    "\n\n## Data\n\n- [Published index (JSON)](" +
    url("data.json") +
    "): Plan fees, allowance scenarios, benchmark results, methodology and evidence links used by this site.\n";
  const entries = Object.keys(routes)
    .map((key) => "  <url><loc>" + escapeHtml(url(key + "/")) + "</loc></url>")
    .join("\n");
  await Promise.all([
    writeFile(
      new URL("robots.txt", dist),
      "User-agent: *\nAllow: /\n\nSitemap: " + url("sitemap.xml") + "\n",
    ),
    writeFile(
      new URL("sitemap.xml", dist),
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        entries +
        "\n</urlset>\n",
    ),
    writeFile(new URL("llms.txt", dist), guide),
  ]);
}
