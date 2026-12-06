// Regenerate the route previews when their titles or the visual identity change.
import { chromium } from "playwright";
import { readFile, mkdir } from "node:fs/promises";
import routes from "../src/routes.json" with { type: "json" };

const root = new URL("../src/", import.meta.url);
const font = (await readFile(new URL("fonts/ui.woff2", root))).toString(
  "base64",
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  await mkdir(new URL("social/", root), { recursive: true });
  for (const [route, [title, description]] of Object.entries(routes)) {
    await page.setContent(`<style>
      @font-face{font-family:Geist;src:url(data:font/woff2;base64,${font});font-weight:100 900}
      *{box-sizing:border-box}body{margin:0;padding:58px 64px;background:#111113;color:#fafafa;font:24px Geist}
      header{display:flex;align-items:center;gap:13px;border-bottom:1px solid #414147;padding-bottom:24px;font-weight:550}
      .mark{display:flex;align-items:end;gap:3px;height:23px}.mark i{width:6px;height:32%;background:#fafafa}.mark i:nth-child(2){height:66%}.mark i:last-child{height:100%}
      h1{font-size:78px;line-height:1.04;font-weight:600;letter-spacing:-.04em;max-width:860px;margin:64px 0 20px;text-wrap:balance}
      p{max-width:840px;color:#c3c3cb;font-size:29px;line-height:1.4;margin:0}footer{position:absolute;bottom:45px;left:64px;color:#c3c3cb;font-size:22px}
      .signature{position:absolute;right:64px;bottom:45px;display:flex;align-items:end;gap:12px;height:72px}
      .signature i{width:40px;background:repeating-linear-gradient(90deg,currentColor 0 4px,transparent 4px 7px);height:33%;color:#64decb}
      .signature i:nth-child(2){height:66%;color:#87adff}.signature i:last-child{height:100%;color:#ff9a74}
    </style><header><span class="mark"><i></i><i></i><i></i></span>Tim’s AI Plan Index</header><h1>${title}</h1><p>${description}</p>
    <footer>By Tim Borovkov</footer><div class="signature" aria-hidden="true"><i></i><i></i><i></i></div>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: new URL("social/" + route + ".png", root).pathname,
    });
  }
} finally {
  await browser.close();
}
