import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const file = new URL('../outputs/AI subscription value.html#compare', import.meta.url);
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome'});
try {
  const server=spawn('bun',[fileURLToPath(new URL('./preview.mjs',import.meta.url))],{
    env:{...process.env,PORT:'0'}, stdio:['ignore','pipe','inherit'],
  });
  try {
    const url=await new Promise((resolve,reject)=>{
      const lines=createInterface({input:server.stdout});
      lines.once('line',line=>{ lines.close(); resolve(line); });
      server.once('error',reject);
      server.once('exit',code=>reject(new Error('Preview exited with code '+code)));
    });
    for(const width of [390,1440]) {
      const page=await browser.newPage({viewport:{width,height:850}});
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.on('requestfailed',request=>errors.push(request.url()));
      const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/data.json');
      await page.goto(url);
      const dataset=await (await response).json();
      await page.locator('#chart .chart-series').first().waitFor();
      assert.equal(await page.locator('#chart .chart-series').count(),dataset.comparisons.premium.length);
      assert.equal(await page.locator('#scoreFigure .score-area').count(),1);
      await page.locator('#featuredStarter').click();
      assert.equal(await page.locator('#chart .chart-series').count(),dataset.comparisons.starter.length);
      await page.locator('.section-tabs a[href="#budget"]').click();
      await page.locator('#budgetQuery').fill('ChatGPT');
      assert.match(await page.locator('#budgetExplorerRows').innerText(),/ChatGPT/);
      await page.goto(new URL('#repositoryPanel',url).href);
      await page.locator('#repositoryBenchmark').selectOption('deepswe');
      await page.locator('#repositoryPanel input[type=search]').fill('GPT-6 Astra High');
      assert.match(await page.locator('#repositoryBody tr:visible').first().innerText(),/GPT-6 Astra/);
      assert.equal(await page.locator('time').first().getAttribute('datetime'),dataset.updated);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log('Verified the static website over HTTP on mobile and desktop.');
  } finally {
    server.kill();
  }
  for (const width of [390, 1440]) {
    const page = await browser.newPage({offline:true, viewport:{width, height:850}});
    const errors=[];
    page.on('pageerror', error=>errors.push(error.message));
    await page.goto(file.href);
    if(await page.evaluate(()=>data.updated==='2026-11-29')) {
      assert.equal(await page.locator('#plotValue').inputValue(),'multiple');
      assert.equal(await page.locator('.score-label').count(),4);
      const points=await page.evaluate(()=>scorePoints.map(p=>({low:p.low,source:p.valueSource})));
      assert.equal(new Set(points.map(p=>p.low)).size,4);
      assert(points.every(p=>p.low>0&&p.source.startsWith('https://')));
      assert.equal(await page.locator('#plotBenchmark').inputValue(),'ramp');
      assert.deepEqual(await page.evaluate(()=>scorePoints.map(p=>p.score)),[73.4,64.4,76.2,67.8]);
      assert.equal(await page.locator('#chart .chart-turn-cost a').count(),4);
      if(await page.locator('#showScorePlot').isVisible()) await page.locator('#showScorePlot').click();
      await page.locator('#plotBenchmark').selectOption('deepswe');
      assert.equal(await page.locator('.score-label').count(),0);
      assert.equal(await page.locator('.score-gaps li').count(),4);
      const deep=await page.evaluate(()=>{
        const score=(model,effort)=>plotScore({model,effort},'deepswe').score;
        return [score('GPT-6 Astra','High'),score('GPT-6.2 Astra','High'),score('Kimi K3','High'),score('Kimi K3','Max')];
      });
      assert.equal(deep[0],100*331/452);
      assert.equal(deep[1],undefined);
      assert.equal(deep[2],undefined);
      assert(Number.isFinite(deep[3]));
      await page.locator('#plotBenchmark').selectOption('ramp');
      await page.locator('#plotEffort').selectOption('Medium');
      assert.equal(await page.locator('.score-label').count(),0);
      await page.locator('#plotEffort').selectOption('High');
      assert.equal(points[0].low,3880/200);
      assert.deepEqual(await page.locator('.point-effort').allTextContents(),['Value · Low effort','Value · Xhigh effort','Value · Medium effort','Value · Medium effort']);
      assert.match(await page.locator('#scoreReadout').textContent(),/High benchmark.*19.4×.*Low effort/);
      assert.match(await page.locator('.score-y-title').textContent(),/High/);

      if(await page.locator('#showValues').isVisible()) await page.locator('#showValues').click();
      const values = page.locator('#chart .chart-series').filter({hasText:'ChatGPT Pro 200'});
      const metric = page.locator('#metricSelect');
      const picker=page.locator('#usageEffort');
      await metric.selectOption({label:'Real T3 Code turns'});
      assert.equal(await picker.inputValue(),'auto');
      assert.equal(await picker.locator('option:checked').textContent(),'Auto · per plan');
      assert.equal(await picker.locator('option[value="High"]').evaluate(option=>option.disabled),true);
      assert.equal(await picker.locator('option[value="Medium"]').textContent(),'Medium (3/4)');
      assert.equal(await page.locator('#chart .chart-fill').count(),4);
      const turnRows=await page.locator('#chart .chart-series').allInnerTexts();
      for(const [i,pattern] of [/GPT-6.1 Sol.*Medium effort[\s\S]*≈ 13,000/,/Grok 4.7.*Xhigh effort[\s\S]*≈ 2,200/,/Gemini 4 Neon.*Medium effort[\s\S]*≈ 13,000/,/Opus 5.5.*Medium effort[\s\S]*≈ 15,000/].entries()) assert.match(turnRows[i],pattern);
      await metric.selectOption({label:'FrontierCode 2.0 full-credit equivalents'});
      assert.match(await values.innerText(),/≈ 3,300[\s\S]*\$0\.41 \/ attempt[\s\S]*33.4% rubric score/);
      const neon=page.locator('#chart .chart-series').filter({hasText:'Google AI Ultra 20×'});
      assert.match(await neon.innerText(),/Medium effort[\s\S]*≈ 1,500[\s\S]*\$2\.42 \/ attempt[\s\S]*36.9% rubric score/);
      await picker.selectOption('Medium');
      assert.equal(await page.locator('#chart .chart-fill').count(),3);
      await page.evaluate(()=>setComparedPlans(['X / Cursor Ultra','Google AI Ultra 20×']));
      assert.equal(await picker.locator('option:checked').textContent(),'Medium (1/2)');
      assert.equal(await page.locator('#chart .chart-fill').count(),1);
      await picker.selectOption('auto');
      assert.equal(await picker.locator('option:checked').textContent(),'Auto · Xhigh');
      assert.equal(await page.locator('#chart .chart-fill').count(),2);
      await page.evaluate(()=>setComparedPlans(['Kiro Power']));
      assert.equal(await picker.locator('option:enabled').count(),1);
      assert.equal(await page.locator('#chart .chart-fill').count(),0);
      await page.evaluate(()=>setComparedPlans(premiumComparison));
      await metric.selectOption({label:'FrontierCode 2.0 task attempts'});
      await picker.selectOption('Low');
      assert.match(await values.innerText(), /≈ 17,000/);
      assert.match(await values.innerText(), /2× Pro 100 estimate/);
      await picker.selectOption('auto');
      await page.evaluate(()=>{ $('plotEffort').value='High'; $('plotEffort').dispatchEvent(new Event('change')); });
      if(await page.locator('#showScorePlot').isVisible()) await page.locator('#showScorePlot').click();
      assert.equal(await page.locator('.score-label').count(),4);
      for(const axis of ['value','multiple','attemptCost']) {
        await page.locator('#plotValue').selectOption(axis);
        assert.equal(await page.locator('.score-label:visible').count(),4);
      }
      for(const axis of ['tasks','perDollar']) {
        await page.locator('#plotValue').selectOption(axis);
        assert.match(await page.locator('.score-gaps li').filter({hasText:'ChatGPT Pro 200'}).innerText(),/High quota unverified.*Low/);
      }
      await page.locator('#plotBenchmark').selectOption('frontier');
      await page.locator('#plotEffort').selectOption('Low');
      assert.equal(await page.locator('.score-label').filter({hasText:'ChatGPT Pro 200'}).count(),1);
      const checks=await page.evaluate(()=>{
        const row=data.capacity.find(r=>r.id==='sol');
        const cap=data.capacity.find(r=>r.plan==='OpenCode Go'&&r.workloadModel==='Grok 4.7');
        const medium=data.capacity.find(r=>r.plan==='ChatGPT Plus'&&r.workloadModel==='GPT-6.2 Sol'&&r.sampleEffort==='Medium');
        return [budgetScenario(row,'High').tasks===null,!!budgetScenario(row,'Low').tasks,!!budgetScenario(cap,'High').tasks,
          !!budgetScenario(medium,'Medium').tasks,budgetScenario(medium,'High').tasks===null,document.documentElement.scrollWidth<=innerWidth];
      });
      assert(checks.every(Boolean));
      await page.evaluate(()=>setComparedPlans(['Claude Max','ChatGPT Pro 200']));
      await page.locator('#plotEffort').selectOption('Xhigh');
      await page.locator('#plotBenchmark').selectOption('intelligence');
      await page.locator('#plotValue').selectOption('tasks');
      assert.deepEqual(await page.locator('.score-only-value').allTextContents(),['57.5 pts','56.0 pts']);
      assert.equal(await page.locator('.score-area.score-categorical:visible').count(),1);
      assert.match(await page.locator('#scoreFigure').innerText(),/tasks per month unavailable at Xhigh/i);
      await page.getByRole('button',{name:'Compare scores by monthly fee'}).click();
      assert.equal(await page.locator('#plotValue').inputValue(),'fee');
      assert.equal(await page.locator('.score-label:visible').count(),2);
      assert.equal(await page.locator('#plotEffort').inputValue(),'Xhigh');
      await page.evaluate(()=>setComparedPlans(['ChatGPT Pro 100']));
      await page.locator('#plotValue').selectOption('tasks');
      for (const effort of ['Low','Medium','High','Xhigh','Max']) {
        await page.locator('#plotEffort').selectOption(effort);
        for (const benchmark of ['intelligence','frontier','terminal']) {
          await page.locator('#plotBenchmark').selectOption(benchmark);
          if (effort==='Low' || effort==='Medium') {
            assert.equal(await page.locator('.score-label:visible').count(),1,effort+' '+benchmark);
            const readout=await page.locator('#scoreReadout').innerText();
            assert(readout.includes(effort==='Low'?'GPT-6.2 Sol':'GPT-6.1 Sol'));
            if(effort==='Medium') assert.match(readout,/assumed 10× Plus quota/);
          } else {
            assert.equal(await page.locator('.score-only-value:visible').count(),1,effort+' '+benchmark);
            assert.match(await page.locator('.score-gaps').innerText(),/Low and Medium/);
          }
        }
      }
      await page.evaluate(()=>setComparedPlans(['ChatGPT Pro 100','Claude Max','Google AI Ultra 5×']));
      await page.locator('#plotEffort').selectOption('High');
      await page.locator('#plotBenchmark').selectOption('frontier');
      await page.locator('#plotValue').selectOption('perDollar');
      assert.deepEqual(await page.locator('.score-only-value').allTextContents(),['40.2%','35.9%','43.3%']);
      const plot=await page.locator('.score-area').boundingBox();
      assert(plot?.height>150);
      if(width>1000) assert(plot.x>(await page.locator('#chart').boundingBox()).x+400);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(process.env.ATLAS_GRAPH_PREVIEW) await page.locator('#scoreFigure').screenshot({path:process.env.ATLAS_GRAPH_PREVIEW+'-'+width+'.png'});
      await page.getByRole('button',{name:'Plot 3 of 3 at Medium'}).click();
      assert.equal(await page.locator('#plotValue').inputValue(),'perDollar');
      assert.equal(await page.locator('#usageEffort').inputValue(),'auto');
      assert.equal(await page.locator('.score-label:visible').count(),3);
    }
    if(width===1440) {
      const audit=await page.evaluate(()=>{
        let combinations=0;
        const failures=[];
        for(const plan of data.catalog) {
          const rows=comparisonCandidates(plan);
          for(const effort of chartEfforts) {
            chartEffort=effort;
            for(const evaluation of Object.keys(plotEvaluations)) {
              $('plotBenchmark').value=evaluation;
              for(const metric of ['attemptCost','fee','value','multiple','tasks','perDollar']) {
                $('plotValue').value=metric;
                const eligible=rows.filter(r=>{
                  const item=budgetScenario(r,effort);
                  const amount=plotAmounts(item,evaluation,metric,plan.metered?null:plan.price);
                  return Number.isFinite(plotScore(item,evaluation).score)&&amount?.every(Number.isFinite);
                });
                renderScoreFigure([plan]);
                if(!!eligible.length!==!!scorePoints.length || !scoreFigure.querySelector('.score-area'))
                  failures.push([plan.name,effort,evaluation,metric]);
                combinations++;
              }
            }
          }
        }
        for(const row of budgetRows) {
          const item=budgetScenario(row);
          if(item.tasks && (!row.fixedAllowance && item.effort!==row.sampleEffort || row.taskCostComparable===false || !item.terminal?.costPerTrial))
            failures.push([row.plan,row.model,'unmatched budget projection']);
        }
        if(data.updated==='2026-11-29') {
          const mimo=data.capacity.find(r=>r.plan==='MiMo Token Plan Lite'&&r.model==='MiMo V2.6 Pro');
          const mimoResult=budgetScenario(mimo);
          if(!Number.isFinite(mimoResult.intelligence)||mimoResult.tasks) failures.push(['MiMo score without sampled quota']);
          const opencode=data.capacity.find(r=>r.plan==='OpenCode Go'&&r.workloadModel==='DeepSeek V4 Pro');
          const openResult=budgetScenario(opencode);
          if(Number.isFinite(openResult.resolved)||openResult.tasks) failures.push(['OpenCode borrowed an unverified dated release']);
          const flash=data.capacity.find(r=>r.id==='p102');
          if(plotScore(budgetScenario(flash,'High'),'ramp').score!==60.8) failures.push(['Verified Flash 1017 Ramp row']);
          if(Number.isFinite(plotScore({model:'DeepSeek V4.1 Flash',effort:'High'},'ramp').score)) failures.push(['Undated Flash borrowed a Ramp score']);
          const warp=data.capacity.find(r=>r.plan==='Warp Build'&&r.workloadModel==='GPT-6.2 Sol');
          if(!(budgetScenario(warp,'Medium').tasks?.[0]>0)) failures.push(['Warp local inference balance']);
        }
        return {combinations,failures};
      });
      assert.deepEqual(audit.failures,[]);
      console.log('Checked '+audit.combinations+' plan, effort, benchmark and value combinations.');
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Verified effort-matched estimates and unavailable states on mobile and desktop.');
} finally {
  await browser.close();
}
