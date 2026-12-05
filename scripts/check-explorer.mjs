import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const html=await readFile(new URL('../outputs/AI subscription value.html',import.meta.url),'utf8');
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
try {
  for(const width of [320,390,768,1440]) {
    const page=await browser.newPage({viewport:{width,height:900},colorScheme:width===1440?'light':'dark',reducedMotion:'reduce'});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('http://explorer.invalid/**',route=>route.fulfill({contentType:'text/html',body:html}));
    await page.goto('http://explorer.invalid/compare/');
    assert.equal(await page.locator('.rank-plan').count(),4);
    assert(await page.locator('#showLevels').isChecked(),'all available levels appear by default');
    assert(await page.locator('.level-point').count()>5);
    await page.locator('#showLevels').uncheck();
    await page.reload();
    assert.equal(await page.locator('.level-point').count(),0,'shared links retain selected-level-only mode');
    assert.equal(await page.locator('#showLevels').isChecked(),false);
    assert.equal(await page.locator('.score-model-fields:visible').count(),1,'one editor at a time');
    assert.match(await page.locator('.rank-plan').first().innerText(),/Google AI Ultra/);
    await page.locator('#scoreRank').selectOption('cost');
    assert.match(await page.locator('.rank-plan').first().innerText(),/ChatGPT Pro 200/);
    const claude=page.locator('.rank-plan[data-score-plan="Claude Ultra"]');
    await claude.focus();
    await page.keyboard.press('Enter');
    assert.equal(await claude.getAttribute('aria-expanded'),'true');
    assert.equal(await page.locator('.score-model-fields:visible').count(),1);
    assert(await page.locator('[data-model-plan="Claude Ultra"]').isVisible());
    assert.match(await page.locator('#scoreReadout').innerText(),/Claude Ultra/);
    await page.locator('[data-effort-plan="Claude Ultra"]').selectOption('Xhigh');
    assert.match(await page.locator('#scoreReadout').innerText(),/\$0.57[\s\S]*Fable 5.2 · Xhigh/);
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.effortPlan),'Claude Ultra','focus survives re-ranking');
    await page.locator('#showLevels').check();
    assert(await page.locator('.level-point').count()>5);
    await page.locator('[data-level-plan="ChatGPT Pro 200"][data-level="Low"]').click();
    assert.match(await page.locator('#scoreReadout').innerText(),/36 pts[\s\S]*GPT-6.2 Astra · Low/);
    assert.equal(await page.locator('[data-effort-plan="ChatGPT Pro 200"]').inputValue(),'Low');
    await page.reload();
    assert.equal(await page.locator('#scoreRank').inputValue(),'cost');
    assert(await page.locator('#showLevels').isChecked());
    assert.equal(await page.locator('[data-effort-plan="ChatGPT Pro 200"]').inputValue(),'Low');
    await page.locator('#plotBenchmark').selectOption('atlas');
    assert.equal(await page.locator('.level-point').count(),0,'no inferred API costs for missing benchmarks');
    assert.equal(await page.locator('.score-dot').count(),0);
    assert.equal(await page.locator('.rank-plan').count(),4,'ranked scores survive missing cost');
    await page.locator('.rank-plan[data-score-plan="Claude Ultra"]').click();
    assert.match(await page.locator('#scoreReadout').innerText(),/Unknown/);
    assert(await page.locator('[data-model-plan="Claude Ultra"]').isVisible());
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'viewport overflow at '+width);
    assert.deepEqual(errors,[]);
    console.log('Explorer verified at '+width+'px: rank, selection, levels, shared state, missing costs.');
    await page.close();
  }
} finally {await browser.close();}
