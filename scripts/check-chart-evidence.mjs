import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const report=JSON.parse(await readFile(new URL('../data/imports/terminal-chart-audit-2026-12-06.json',import.meta.url),'utf8'));
const rows=JSON.parse(await readFile(new URL('../data/benchmarks/terminal-model-cards.json',import.meta.url),'utf8'));
for(const addition of report.additions) {
  const row=rows.find(r=>r.model===addition.model&&r.effort===addition.effort);
  assert.equal(row.fraction,addition.observation.value/100);
  assert.equal(row.costPerTrial,addition.observation.costUsd);
  assert.equal(row.harness.toLowerCase(),addition.observation.harness.toLowerCase());
}
const html=await readFile(new URL('../outputs/AI subscription value.html',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
try {
  for(const width of [320,390,1440]) {
    const page=await browser.newPage({viewport:{width,height:1000},colorScheme:'dark'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('http://evidence.invalid/**',r=>r.fulfill({contentType:'text/html',body:html}));
    await page.goto('http://evidence.invalid/compare/?benchmark=terminal&focus=');
    assert.equal(await page.locator('.score-dot.active').count(),0,'no automatic highlighted points');
    assert.equal(await page.evaluate(()=>scoreFocus),'','default readout is not an inspected/pinned point');
    assert.equal(await page.locator('.frontier-legend,.frontier-line').count(),0);
    assert.equal(await page.locator('.value-evidence-note').getAttribute('open'),null);
    assert.match(await page.locator('.rank-value').first().innerText(),/≈/,'subscription costs always look approximate');
    const older=page.locator('.point-toggle[data-level-model="GPT-6.1 Sol"][data-level="Low"]');
    await older.focus();await page.keyboard.press('Enter');
    assert.match(await page.locator('#scoreHighlights').innerText(),/GPT-6.1 Sol Low[\s\S]*Cost estimated from Medium allowance/);
    assert.match(await page.locator('#scorePeek').innerText(),/Allowance reused from Medium reasoning/);
    await page.locator('#clearScoreHighlights').click();
    assert.equal(await page.locator('.score-dot.active').count(),0);
    assert.equal(await page.evaluate(()=>scoreFocus),'');
    assert.doesNotMatch(await page.locator('#scoreReadout').innerText(),/GPT-6.1 Sol · Low/);
    assert.equal(await page.locator('.score-inspected-point:visible').count(),0);
    await page.reload();
    assert.equal(await page.locator('.score-dot.active').count(),0,'clear stays clear after reload');
    assert.equal(await page.evaluate(()=>scoreFocus),'');
    await older.focus();await page.keyboard.press('Enter');await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>scoreFocus),'','unpinning last point also clears inspection');
    await page.locator('.value-evidence-note summary').click();
    assert.equal(await page.locator('.value-evidence-note li').count(),4,'one explanation per plan');
    const copy=await page.locator('.value-evidence-note').innerText();
    assert.doesNotMatch(copy,/editorial|unquantified|contender|review due|Sample date unknown|configuration/);
    await page.locator('.value-evidence-note summary').click();
    assert(await page.evaluate(()=>plottedScorePoints.every(p=>p.context?.toLowerCase()==='mini-swe-agent')),'same harness for all default Terminal points');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#plotValue').selectOption('attemptCost');
    await page.locator('.point-toggle[data-level-model="GPT-6.1 Sol"][data-level="Low"]').focus();await page.keyboard.press('Enter');
    assert.match(await page.locator('#scoreHighlights').innerText(),/Reported API cost/);
    await page.locator('#plotValue').selectOption('subscriptionCost');
    await page.locator('#clearScoreHighlights').click();
    await page.mouse.move(0,0);
    await page.screenshot({path:`outputs/chart-evidence-${width}.png`,fullPage:true});
    assert.deepEqual(errors,[]);await page.close();
    console.log('Chart source and selection checks passed at '+width+'px');
  }
} finally {await browser.close();}
