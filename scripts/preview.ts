import routes from "../src/routes.json" with { type: "json" };
import { fileURLToPath } from "node:url";

const dist = new URL("../dist/", import.meta.url);
const buildScript = fileURLToPath(new URL("./build.ts", import.meta.url));
const dev = process.argv.includes("--dev");
const files = new Set([
  "robots.txt",
  "sitemap.xml",
  "llms.txt",
  "favicon.ico",
  "favicon.svg",
  "apple-touch-icon.png",
  "analytics.js",
  "index.html",
  "app.js",
  "styles.css",
  "data.json",
  "fonts/ui.woff2",
  "fonts/editorial.woff2",
  "fonts/ui-OFL.txt",
  "fonts/editorial-OFL.txt",
]);
for (const section of Object.keys(routes)) {
  files.add(section + "/index.html");
  files.add("social/" + section + ".png");
}
let building: Promise<unknown> | undefined;
const server = Bun.serve({
  hostname: process.argv.includes("--public") ? "0.0.0.0" : "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  async fetch(request) {
    const url = new URL(request.url);
    const route = url.pathname.slice(1);
    if (["budget", "budget/", "budget/index.html"].includes(route)) {
      url.pathname = "/plans/";
      url.searchParams.set("view", "workloads");
      return Response.redirect(url.href, 308);
    }
    if (Object.hasOwn(routes, route)) {
      url.pathname += "/";
      return Response.redirect(url.href, 308);
    }
    const path = !route || route.endsWith("/") ? route + "index.html" : route;
    if (!files.has(path)) return new Response("Not found", { status: 404 });
    if (dev && path.endsWith("index.html")) {
      building ??= Bun.$`${process.execPath} ${buildScript}`
        .quiet()
        .finally(() => {
          building = undefined;
        });
      try {
        await building;
      } catch (error) {
        return new Response(
          error instanceof Error && "stderr" in error
            ? String(error.stderr)
            : String(error),
          { status: 500 },
        );
      }
    }
    const file = Bun.file(new URL(path, dist));
    if (!(await file.exists()))
      return new Response("Run bun run build first.", { status: 404 });
    if (path.endsWith("index.html")) {
      const html = (await file.text()).replace(
        /((?:property="og:image"|name="twitter:image") content=")([^"]+)"/g,
        (_, prefix, image) => prefix + new URL(image, url).href + '"',
      );
      return new Response(html, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        },
      });
    }
    return new Response(file, { headers: { "Cache-Control": "no-cache" } });
  },
});
console.log(server.url.href);
