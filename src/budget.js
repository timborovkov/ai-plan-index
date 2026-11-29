const budgetBenchmarks = new Map(data.benchmarkCosts.map(b=>[frontierKey(b.model,b.effort),b]));
const terminalByEffort = new Map(data.terminalTrials.map(([name,effort,harness,solved,trials,cost])=>{
  // The benchmark records used in this guide identify these two dated DeepSeek builds.
  const model=name.replace(/^DeepSeek V4\.1 Flash 1017$/,'DeepSeek V4.1 Flash')
    .replace(/^DeepSeek V4 Pro 0813$/,'DeepSeek V4 Pro');
  return [frontierKey(model,effort),{harness,solved,trials,cost,fraction:solved/trials,costPerTrial:cost/trials,source:data.sources.terminalSource}];
}));
// Prefer a common harness for comparisons. Retain leaderboard coverage for other efforts.
for(const run of data.aaTerminalRuns) terminalByEffort.set(frontierKey(run.model,run.effort),run);
const budgetHeaders = document.querySelectorAll('[data-budget-sort]');
const budgetRows=data.capacity.filter(row=>Number.isFinite(row.price)&&(!row.historicalSnapshot||row.id==='sol'));
const planProvider=row=>row.plan.startsWith('X / Cursor')?'X / Cursor':row.provider==='Devin'?'Cognition':row.provider;
function budgetModelName(row) {
  return row.workloadModel
    .replace(/^Qwen4-Max$/,'Qwen4 Max');
}
function populateBudgetSelect(select,labels) {
  const previous=select.value;
  select.length=1;
  for(const name of distinct(labels).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))) select.add(new Option(name,name));
  if(labels.includes(previous)) select.value=previous;
}
function updateBudgetModels() {
  const provider=$('budgetProvider').value;
  populateBudgetSelect($('budgetModel'),budgetRows.filter(r=>!provider||planProvider(r)===provider).map(budgetModelName));
}
populateBudgetSelect($('budgetProvider'),budgetRows.map(planProvider));
updateBudgetModels();
$('budgetProvider').addEventListener('change',()=>{updateBudgetModels();filterBudget()});

const refinePanel=$('budgetRefine');
const refineToggle=$('budgetFiltersToggle');
function showBudgetFilters(open) {
  refinePanel.hidden=!open;
  refineToggle.setAttribute('aria-expanded',String(open));
}
refineToggle.addEventListener('click',()=>showBudgetFilters(refinePanel.hidden));
refinePanel.addEventListener('keydown',event=>{
  if(event.key==='Escape') {
    showBudgetFilters(false);
    refineToggle.focus();
  }
});
$('budgetReset').addEventListener('click',()=>{
  $('budgetProvider').value='';
  updateBudgetModels();
  $('budgetModel').value='';
  $('budgetMax').value=$('budgetMax').defaultValue;
  $('budgetPublished').checked=false;
  $('budgetHosted').checked=false;
  filterBudget();
  $('budgetProvider').focus();
});
$('budgetDirection').addEventListener('click',()=>{
  $('budgetDirection').value=$('budgetDirection').value==='desc'?'asc':'desc';
  filterBudget();
});

function budgetEffort(row) {
  if(row.sampleEffort) return row.sampleEffort;
  // For a score-only row or a fixed dollar pool, show an actual tested effort.
  // Prefer a run covering both columns, with stable ties independent of scores.
  const efforts=[...new Set([row.scenarioEffort,'Default','High','Max','Xhigh','Medium','Low','None','Non-reasoning','Max + fallback'].filter(Boolean))];
  const coverage=effort=>{
    const key=frontierKey(row.workloadModel,effort);
    return Number(terminalByEffort.has(key))+Number(Number.isFinite(budgetBenchmarks.get(key)?.aaScore));
  };
  return efforts.sort((a,b)=>coverage(b)-coverage(a)).find(e=>coverage(e)>0)||row.scenarioEffort;
}
function budgetScenario(row, effort=budgetEffort(row)) {
  const model=row.workloadModel;
  const key=effort && frontierKey(model,effort);
  const benchmark=budgetBenchmarks.get(key);
  const terminal=terminalByEffort.get(key);
  const hasValue=Number.isFinite(row.low)&&Number.isFinite(row.high);
  const value=hasValue?[row.low*share,row.high*share]:null;
  const multiple=value&&row.price>0?value.map(n=>n/row.price):null;
  // Use the cost of the entire benchmark run, including unsuccessful trials.
  // Only use an allowance for a task projection where its API-rate basis is comparable.
  const tasks=value&&allowanceMatches(row,effort)&&terminal?.costPerTrial>0&&row.taskCostComparable!==false?value.map(n=>n*terminal.fraction/terminal.costPerTrial):null;
  const resolved=terminal?terminal.fraction*100:null;
  return {row,model,effort,benchmark,terminal,multiple,value,tasks,resolved,intelligence:benchmark?.aaScore};
}

function budgetRange(pair,format) {
  if(!pair) return '—';
  const [low,high]=pair.map(format);
  return low===high?low:low+'–'+high;
}

function renderBudgetRow(item) {
  const {row:r,model,effort,benchmark,terminal,value,multiple,tasks,resolved,intelligence}=item;
  const dollars=budgetRange(value,formats.money);
  const ratio=budgetRange(multiple,n=>Number(n.toFixed(1))+'×');
  const estimates=budgetRange(tasks,n=>n>0&&n<1?'&lt;1':int.format(n));
  const effortNote=effort?' · '+effort+(r.sampleEffort?' effort':' benchmark'):'';
  const allowanceNote=effort&&!r.sampleEffort&&!r.fixedAllowance&&value?' · allowance effort unreported':'';
  const rate=money(r.price)+(r.metered?' top-up':(r.billingUnit||planByName.get(r.plan)?.billingUnit)==='seat'?'/seat/mo':'/mo');
  const rates=data.models.some(entry=>includes(model,entry.name))?'<a href="#rates" data-budget-rates="'+esc(model)+'">Token rates</a>':'';
  const evidence=withLinks(rates,link(r.source,'Allowance evidence'),r.methodSource!==r.source&&link(r.methodSource,'Method'),r.planSource!==r.source&&link(r.planSource,'Plan terms'));
  const taskMethod=!tasks?'':terminal.trials?'<p>Benchmark inference cost '+money(terminal.cost)+' across '+terminal.trials+' trials, including failures. Projected resolutions = usable API value × '+terminal.solved+' ÷ '+money(terminal.cost)+'.</p>':
    '<p>Estimated resolutions = usable API value × '+formats.percent(resolved)+' ÷ '+money(terminal.costPerTrial)+' per attempt. The cost per attempt is the model card’s Terminal-Bench cost contribution divided by its '+link('https://artificialanalysis.ai/methodology/intelligence-benchmarking','10% Index weight')+'.</p>';
  const solved=terminal?link(terminal.source,formats.percent(resolved)):'—';
  const intelligenceScore=Number.isFinite(intelligence)?link(benchmark.aaSource,intelligence.toFixed(1)):'—';
  return '<tr><th scope="row"><b class="record-primary">'+planNameLink(r.plan,r.planSource)+'</b><small>'+esc(rate+' · '+model+effortNote+allowanceNote)+'</small>'
    +'<details class="inline"><summary>'+esc(r.basis)+'</summary><p>'+esc(r.method)+'</p>'+taskMethod+'<p>'+evidence+'</p></details></th>'
    +'<td data-label="Value / $1 paid"><b>'+ratio+'</b></td><td data-label="API value"><b>'+dollars+'</b></td>'
    +'<td data-label="Est. tasks resolved"><b>'+(tasks?'≈ '+estimates:'—')+'</b><small>'+(tasks?(r.metered?'per top-up':'per month'):'')+'</small></td>'
    +'<td data-label="Measured resolution"><b>'+solved+'</b>'+(terminal?'<small>'+(terminal.trials?terminal.solved+' / '+terminal.trials+' trials · ':'')+esc(terminal.harness)+'</small>':'')+'</td>'
    +'<td data-label="Intelligence Index"><b>'+intelligenceScore+'</b></td></tr>';
}

function renderBudgetExplorer() {
  const maxFee=$('budgetMax').value.trim()===''?Infinity:safeNumber($('budgetMax'));
  const query=$('budgetQuery').value;
  const metric=$('budgetMetric').value;
  const published=$('budgetPublished').checked;
  const hosted=$('budgetHosted').checked;
  const budgetAscending=$('budgetDirection').value==='asc';
  const provider=$('budgetProvider').value;
  const model=$('budgetModel').value;
  const candidates=budgetRows.filter(r=>r.price<=maxFee&&(!provider||planProvider(r)===provider)&&(!model||budgetModelName(r)===model)
    && includes(query,r.plan,r.model) && (!published||r.category==='published') && (!hosted||r.cloud==='Hosted'));
  const rows=candidates.map(row=>budgetScenario(row));
  const score=item=>Array.isArray(item[metric])?item[metric][0]:item[metric];
  const covered=rows.filter(item=>Number.isFinite(score(item))).length;
  rows.sort((a,b)=>{
    const x=score(a),y=score(b);
    if(Number.isFinite(x)!==Number.isFinite(y)) return Number.isFinite(x)?-1:1;
    return (Number.isFinite(x)?(budgetAscending?x-y:y-x):0)||a.row.price-b.row.price||byAlpha(a.row.plan,b.row.plan);
  });
  budgetPage=Math.min(budgetPage,Math.max(0,Math.ceil(rows.length/budgetPageSize)-1));
  const offset=budgetPage*budgetPageSize;
  $('budgetExplorerRows').innerHTML=rows.slice(offset,offset+budgetPageSize).map(renderBudgetRow).join('')
    ||'<tr><td colspan="6" class="empty">No workloads match these filters.</td></tr>';
  $('budgetCount').textContent=rows.length?(offset+1)+'–'+Math.min(rows.length,offset+budgetPageSize)+' of '+rows.length:'0 results';
  $('budgetPrev').disabled=budgetPage===0;
  $('budgetNext').disabled=offset+budgetPageSize>=rows.length;
  $('budgetPager').hidden=rows.length===0;
  const changedLimit=$('budgetMax').value!==$('budgetMax').defaultValue;
  const facets=[provider,model,published?'Published caps':'',hosted?'Hosted agents':''].filter(Boolean);
  const count=facets.length+Number(changedLimit);
  $('budgetFilterCount').hidden=!count;
  $('budgetFilterCount').textContent=String(count);
  $('budgetReset').disabled=!count;
  const limit=Number.isFinite(maxFee)?'Up to '+money(maxFee):'Any budget';
  $('budgetResultSummary').textContent=[rows.length+' workload'+(rows.length===1?'':'s'),limit,...facets].join(' · ');
  const direction=$('budgetDirection');
  direction.textContent=budgetAscending?'↑':'↓';
  direction.title=budgetAscending?'Lowest first. Switch to highest first.':'Highest first. Switch to lowest first.';
  direction.setAttribute('aria-label',direction.title);
  $('budgetContext').textContent=covered+' of '+rows.length+' matching workloads have this metric. API value and task estimates assume '+Math.round(share*100)+'% allowance use.';
  for(const button of budgetHeaders) {
    const active=button.dataset.budgetSort===metric;
    if(active) button.parentElement.setAttribute('aria-sort',budgetAscending?'ascending':'descending');
    else button.parentElement.removeAttribute('aria-sort');
  }
}
for(const button of budgetHeaders) button.addEventListener('click',()=>{
  const metric=button.dataset.budgetSort;
  $('budgetDirection').value=$('budgetMetric').value===metric&&$('budgetDirection').value==='desc'?'asc':'desc';
  $('budgetMetric').value=metric;
  filterBudget();
});
$('budgetMetric').addEventListener('change',()=>{$('budgetDirection').value='desc'});

$('budgetExplorerRows').addEventListener('click',event=>{
  const anchor=event.target.closest('[data-budget-rates]');
  if(!anchor||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return;
  exactModel='';
  $('modelRoute').value='';
  $('modelSearch').value=anchor.dataset.budgetRates;
  renderModels();
});
