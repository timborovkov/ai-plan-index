import { readFile, writeFile, mkdir, copyFile, rename } from "node:fs/promises";
import { Script } from "node:vm";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import routes from "../src/routes.json" with { type: "json" };
import { renderPlaceholders } from "./loading.ts";
import {
  type Route,
  discoveryPages,
  readingView,
  schema,
  writeDiscovery,
} from "./discovery.ts";
import { loadIndex } from "./data.ts";

const root = new URL("../", import.meta.url);
const src = new URL("src/", root);
const dist = new URL("dist/", root);
const read = (name: string) => readFile(new URL(name, src), "utf8");
// Preserve the shared browser scope for the offline file and its chart checks.
const modules = {
  __ATLAS_TABLE_HELPERS__: "mobile-tables.ts",
  __ATLAS_COMPARATOR__: "plan-compare.ts",
  __ATLAS_NAVIGATION__: "navigation.ts",
  __ATLAS_CHART__: "chart.ts",
  __ATLAS_BUDGET__: "budget.ts",
  __ATLAS_DECIDE__: "decide.ts",
  __ATLAS_BENCHMARKS__: "benchmarks.ts",
  __ATLAS_SELECT__: "select.ts",
  __ATLAS_URL_STATE__: "url-state.ts",
};
const [
  data,
  template,
  styles,
  appTemplate,
  loadingSource,
  theme,
  themeControls,
  dom,
  marks,
  analytics,
  budgetRedirect,
  react,
  parts,
] = await Promise.all([
  loadIndex(),
  read("index.html"),
  read("styles.css"),
  read("app.ts"),
  read("loading.ts"),
  read("theme.ts"),
  read("theme-controls.ts"),
  read("dom.ts"),
  read("provider-marks.json"),
  read("analytics.ts"),
  read("budget-redirect.ts"),
  Bun.build({
    entrypoints: [fileURLToPath(new URL("views.tsx", src))],
    target: "browser",
    format: "iife",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
  }),
  Promise.all(
    Object.entries(modules).map(
      async ([marker, name]) => [marker, await read(name)] as const,
    ),
  ),
]);
const app = parts.reduce(
  (text, [marker, body]) => text.replace("// " + marker, () => body),
  appTemplate,
);
const json = JSON.stringify(data);
const digest = createHash("sha256").update(json).digest("hex").slice(0, 12);
const transpiler = new Bun.Transpiler({ loader: "ts", target: "browser" });
const reactViews = await react.outputs[0].text();
const source =
  "const providerMarks = " +
  marks +
  ";\nconst routeTitles = " +
  JSON.stringify(routes) +
  ";\n" +
  app;
const transpileApp = (expression: string) =>
  reactViews +
  "\n" +
  transpiler.transformSync(source.replace("loadIndexData()", () => expression));
const offlineApp = transpileApp("JSON.parse($('atlasData').textContent ?? '')");
new Script(offlineApp, { filename: "app.js" });
const webApp =
  transpileApp(`await fetch(new URL('./data.json?v=${digest}', import.meta.url)).then(response => {
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
})`);
const inline = (script: string) =>
  "<script>\n" + script.replace(/<\/script/gi, "<\\/script") + "\n</script>";
const themeScript = inline(transpiler.transformSync(dom + "\n" + theme));
const themeControlsScript = inline(transpiler.transformSync(themeControls));
const loadingScript = inline(
  transpiler.transformSync("{\n" + loadingSource + "\n}"),
);
const displayDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(data.updated));
function page(styleEntry: string, appEntry: string, web = false) {
  return renderPlaceholders(template, web)
    .replaceAll("__SNAPSHOT_ISO__", data.updated)
    .replaceAll("__SNAPSHOT_DISPLAY__", displayDate)
    .replace("__LOAD_STATE__", web ? ' data-load="pending"' : "")
    .replace("__THEME_ENTRY__", () => themeScript)
    .replace("__THEME_CONTROLS_ENTRY__", () => themeControlsScript)
    .replace("__STYLE_ENTRY__", () => styleEntry)
    .replace("__APP_ENTRY__", () => appEntry);
}
await Promise.all([
  mkdir(new URL("fonts/", dist), { recursive: true }),
  mkdir(new URL("outputs/", root), { recursive: true }),
]);
let offlineStyles = styles;
for (const name of ["ui", "display"]) {
  const path = "fonts/" + name + ".woff2";
  const [font, license] = await Promise.all([
    readFile(new URL(path, src)),
    read("fonts/" + name + "-OFL.txt"),
  ]);
  offlineStyles =
    "/*\n" +
    license +
    "\n*/\n" +
    offlineStyles.replace(
      "./" + path,
      "data:font/woff2;base64," + font.toString("base64"),
    );
  await Promise.all([
    writeFile(new URL(path, dist), font),
    copyFile(
      new URL("fonts/" + name + "-OFL.txt", src),
      new URL("fonts/" + name + "-OFL.txt", dist),
    ),
  ]);
}
const offlinePage = page(
  "<style>\n" + offlineStyles + "\n</style>",
  '<script id="atlasData" type="application/json">' +
    json.replaceAll("<", "\\u003c") +
    "</script>\n" +
    inline(offlineApp),
)
  .replace("__ROOT__", "./")
  .replace("__SECTION__", "compare")
  .replace("__SOCIAL_META__", "");
const offlinePath = new URL("outputs/AI subscription value.html", root);
const tempPath = new URL("outputs/.offline-" + process.pid + ".tmp", root);
await Promise.all([
  writeFile(new URL("analytics.js", dist), transpiler.transformSync(analytics)),
  writeFile(new URL("app.js", dist), webApp),
  writeFile(new URL("styles.css", dist), styles),
  writeFile(new URL("data.json", dist), json),
  writeFile(tempPath, offlinePage),
]);
await rename(tempPath, offlinePath);
await mkdir(new URL("social/", dist), { recursive: true });
const publicRoot = new URL(
  (process.env.SITE_URL || "https://plans.timb.dev").replace(/\/?$/, "/"),
);
const readings = discoveryPages(data);
await writeDiscovery(dist, publicRoot, data);
for (const asset of ["favicon.svg", "favicon.ico", "apple-touch-icon.png"]) {
  await copyFile(new URL(asset, src), new URL(asset, dist));
}
const modelViews: Record<string, string> = {
  overviewPanel: "overview",
  boardPanel: "benchmarks",
  tokenPanel: "rates",
  benchmarkPanel: "costs",
  terminalPanel: "terminal",
  repositoryPanel: "repository",
};
for (const [section, [title, description]] of Object.entries(routes)) {
  await copyFile(
    new URL("social/" + section + ".png", src),
    new URL("social/" + section + ".png", dist),
  );
  for (const home of section === "decide" ? [false, true] : [false]) {
    const base = home ? "./" : "../";
    // Icons and llms.txt can be fetched after the app rewrites the address
    // (for example / to /decide/), so they resolve from the site root.
    const rootPath = publicRoot.pathname;
    const directory = home ? dist : new URL(section + "/", dist);
    await mkdir(directory, { recursive: true });
    const image = new URL("social/" + section + ".png", publicRoot).href;
    const canonical = new URL(section + "/", publicRoot).href;
    const meta =
      '<link rel="canonical" href="' +
      canonical +
      '"><meta property="og:url" content="' +
      canonical +
      '">' +
      '<link rel="icon" href="' +
      rootPath +
      'favicon.ico" sizes="16x16 32x32 48x48 64x64"><link rel="icon" href="' +
      rootPath +
      'favicon.svg" type="image/svg+xml" sizes="any"><link rel="apple-touch-icon" href="' +
      rootPath +
      'apple-touch-icon.png">' +
      '<link rel="describedby" href="' +
      rootPath +
      'llms.txt" type="text/plain"><script defer src="' +
      base +
      'analytics.js"></script>' +
      '<meta property="og:image" content="' +
      image +
      '"><meta name="twitter:image" content="' +
      image +
      '">' +
      '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/png">' +
      '<meta property="og:image:alt" content="' +
      title +
      ' — Tim’s AI Plan Index"><meta name="twitter:image:alt" content="' +
      title +
      ' — Tim’s AI Plan Index">';
    const pane = section === "models" ? "rates" : section;
    const webPage = page(
      '<link rel="stylesheet" href="' +
        base +
        'styles.css">' +
        '<link rel="modulepreload" href="' +
        base +
        'app.js">' +
        '<link rel="preload" as="fetch" crossorigin href="' +
        base +
        "data.json?v=" +
        digest +
        '">',
      loadingScript.replace("__APP_MODULE_URL__", base + "app.js"),
      true,
    )
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () =>
        schema(section as Route, publicRoot, data.updated),
      )
      .replace(/<noscript>[\s\S]*?<\/noscript>/, () =>
        readingView(
          readings[section as Route],
          section as Route,
          base,
          data.updated,
        ),
      )
      .replace("__ROOT__", base)
      .replace("__SECTION__", section)
      .replace("__SOCIAL_META__", meta)
      .replace(
        /<title>.*?<\/title>/,
        "<title>" + title + " | Tim’s AI Plan Index</title>",
      )
      .replace(
        /((?:property="og:title"|name="twitter:title") content=")[^"]*/g,
        "$1" + title + " | Tim’s AI Plan Index",
      )
      .replace(
        /((?:property="og:description"|name="(?:twitter:)?description") content=")[^"]*/g,
        "$1" + description,
      )
      .replace(/href="#([\w-]+)"/g, (_, id) => {
        const target =
          id === "workloadRankings"
            ? "plans/?view=workloads"
            : modelViews[id]
              ? "models/" +
                (id === "overviewPanel" ? "" : "?view=" + modelViews[id])
              : id === "rates"
                ? "models/"
                : id === "usage-chart"
                  ? "compare/#usage-chart"
                  : id + "/";
        return 'data-route="' + id + '" href="' + base + target + '"';
      })
      .replace(
        /(<section id="([^"]+)" class="workspace-pane[^"]*"[^>]*?)>/g,
        (_, tag, id) =>
          tag.replace(" hidden", "") + (id === pane ? "" : " hidden") + ">",
      )
      .replace(
        '<section id="guideIntro"',
        section === "compare"
          ? '<section id="guideIntro"'
          : '<section hidden id="guideIntro"',
      );
    await writeFile(new URL("index.html", directory), webPage);
  }
}
// Static hosts serve this entry point for previously shared Budget links.
await mkdir(new URL("budget/", dist), { recursive: true });
await writeFile(
  new URL("budget/index.html", dist),
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Workload rankings · Plans</title>${inline(transpiler.transformSync(budgetRedirect))}<a href="../plans/?view=workloads">Open workload rankings</a></html>`,
);
// Railway static Websites serve dist/404.html for unmatched paths once the
// root Staticfile turns off the SPA index.html fallback.
await writeFile(
  new URL("404.html", dist),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>Page not found | Tim’s AI Plan Index</title>
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48 64x64">
<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script>
(() => {
  let preference = "system";
  try {
    const stored = localStorage.getItem("ai-subscriptions-theme");
    if (stored === "light" || stored === "dark") preference = stored;
  } catch {}
  const dark = preference === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : preference === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
</script>
<link rel="stylesheet" href="/styles.css">
<style>
  .not-found { min-block-size: 100dvh; display: grid; place-items: center; padding: 48px var(--gutter); text-align: center; }
  .not-found-card { display: grid; justify-items: center; gap: 14px; max-inline-size: 34rem; }
  .not-found .brand { margin-block-end: 18px; }
  .not-found-code { margin: 0; color: var(--muted); font-size: var(--text-caption); letter-spacing: .14em; text-transform: uppercase; }
  .not-found h1 { margin: 0; font: var(--weight-regular) var(--text-title)/1.15 var(--editorial); letter-spacing: -.02em; }
  .not-found p { margin: 0; color: var(--muted); font-size: var(--text-reading); }
  .not-found-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 18px; margin-block-start: 12px; }
  .not-found-actions .choose-plans { min-block-size: 40px; padding: 8px 16px; border: 1px solid var(--accent); border-radius: var(--radius-sm); text-decoration: none; font-size: var(--text-ui); }
  .not-found-actions .not-found-secondary { display: inline-flex; align-items: center; min-block-size: 40px; font-size: var(--text-ui); }
</style>
</head>
<body>
<main class="not-found">
  <div class="not-found-card">
    <a class="brand" href="/compare/">Tim's AI Plan Index</a>
    <p class="not-found-code">404 · Page not found</p>
    <h1>This page doesn’t exist.</h1>
    <p>The link may be outdated or mistyped. The plan directory lists every AI coding subscription in the index.</p>
    <div class="not-found-actions">
      <a class="choose-plans" href="/plans/">Open the plan directory</a>
      <a class="not-found-secondary" href="/compare/">Compare plans</a>
    </div>
  </div>
</main>
</body>
</html>
`,
);
// Railway static Websites compile these into the edge release (see vercel.json too).
const redirectLines = [
  "/budget  /plans/?view=workloads  308!",
  "/budget/  /plans/?view=workloads  308!",
  "/budget/index.html  /plans/?view=workloads  308!",
  ...Object.keys(routes).map((section) => `/${section}  /${section}/  308`),
];
await writeFile(new URL("_redirects", dist), redirectLines.join("\n") + "\n");
console.log(
  "Built dist/ and the offline index for " +
    data.catalog.length +
    " plans (" +
    data.updated +
    ").",
);
