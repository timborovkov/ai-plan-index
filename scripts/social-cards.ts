// Regenerate the route previews when their titles or the visual identity change.
import { chromium } from "playwright";
import { readFile, mkdir } from "node:fs/promises";
import routes from "../src/routes.json" with { type: "json" };

const root = new URL("../src/", import.meta.url);
const [font, display] = await Promise.all(
  ["ui", "display"].map(async (name) =>
    (await readFile(new URL("fonts/" + name + ".woff2", root))).toString(
      "base64",
    ),
  ),
);
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.CHROME_CHANNEL || "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  await mkdir(new URL("social/", root), { recursive: true });
  for (const [route, [title, description]] of Object.entries(routes)) {
    await page.setContent(`<style>
      @font-face{font-family:Geist;src:url(data:font/woff2;base64,${font});font-weight:100 900}
      @font-face{font-family:Bricolage;src:url(data:font/woff2;base64,${display});font-weight:200 800;font-stretch:75% 100%}
      *{box-sizing:border-box}body{margin:0;padding:54px 64px;background:#ffd84d;color:#17140a;font:24px Geist}
      header{display:flex;align-items:center;gap:12px;border-bottom:3px solid #17140a;padding-bottom:22px;font:600 28px Bricolage;font-stretch:90%;letter-spacing:-.02em}
      header svg{width:30px;height:30px;fill:#17140a}header svg circle{fill:#ffd84d}
      header::after{content:"";margin-left:auto;width:22px;height:22px;border-radius:50%;background:#ffffff;box-shadow:inset 0 2px 3px #0003}
      h1{font:800 92px/.96 Bricolage;font-stretch:80%;letter-spacing:-.012em;max-width:1000px;margin:50px 0 22px;text-wrap:balance}
      p{max-width:860px;color:#3d3613;font-size:28px;line-height:1.38;margin:0}footer{position:absolute;bottom:42px;left:64px;font-size:22px;font-weight:500}
    </style><header><svg viewBox="0 0 24 24"><path d="M3 4.5h10.2L21 12l-7.8 7.5H3z"/><circle cx="8" cy="12" r="1.9"/></svg>Tim’s AI Plan Index</header><h1>${title}</h1><p>${description}</p>
    <footer>By Tim Borovkov · plans.timb.dev</footer>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: new URL("social/" + route + ".png", root).pathname,
    });
  }
} finally {
  await browser.close();
}
