'use strict';
__ATLAS_TABLE_HELPERS__
const data = __LOAD_DATA__;
const $ = id => document.getElementById(id);
const modelDb = new Map(data.models.map(r => [r.id,r]));
const distinct = xs => [...new Set(xs)];
const int = new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const currency = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
const rateNumber = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:6});
const money = n => n == null ? '—' : currency.format(n);
const fee = n => n == null ? 'Regional' : money(n);
const moneyRounded = n => '$'+int.format(n);
const priceRate = n => n == null ? '—' : '$'+rateNumber.format(n);
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link = (url,label,cssClass='') => /^https:\/\//.test(url||'') ? '<a'+(cssClass?' class="'+esc(cssClass)+'"':'')+' target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+'</a>' : '';
const withLinks = (...bits) => bits.filter(Boolean).join(' · ');
const hostLabel = value => value==='Hosted' ? 'Hosted' : value==='Verify' ? 'Verify access' : value==='—' ? '—' : value;
const measure = n => n<.01 ? '$'+n.toFixed(4) : '$'+n.toFixed(2);
const costRatio = n => '$'+n.toFixed(n<.01?4:n<1?3:2);
const formats = {
  price:n=>money(n), money:n=>n>0&&n<100 ? money(n) : moneyRounded(n),
  ratio:costRatio, count:n=>int.format(n), percent:n=>n.toFixed(1)+'%'
};
const stages = [
  {id:'price', short:'Plan fee', name:'Monthly plan fee', unit:'USD / month', fmt:'price', desc:'Listed fee for one seat before tax. API top-ups are labeled separately.', calc:'Monthly subscription fee'},
  {id:'base', short:'API value', name:'API-equivalent value', unit:'API USD / month', fmt:'money', desc:'Estimated cost of the included usage at model API rates.', calc:'Base plan capacity × allowance used'},
  {id:'reset', short:'With resets', name:'API value with observed resets', unit:'API USD / month', fmt:'money', desc:'Hatching marks extra usage from documented resets in a historical 30-day window.', calc:'(Base capacity + observed reset allowance) × allowance used'},
  {id:'aa', short:'AA tasks', name:'Artificial Analysis Index tasks', unit:'Benchmark tasks / month', fmt:'count', desc:'Estimated task count using API costs from the Artificial Analysis Intelligence Index.', calc:'API value with resets ÷ API cost per AA task', source:'aa'},
  {id:'frontier', short:'FrontierCode attempts', name:'FrontierCode 2.0 task attempts', unit:'Benchmark tasks / month', fmt:'count', desc:'Each estimate divides an allowance valued at API prices by the cost of one benchmark attempt. Usage samples must match the selected reasoning effort.', calc:'API value with resets ÷ API cost per FrontierCode task', source:'frontier'},
  {id:'solved', short:'FrontierCode score', name:'FrontierCode 2.0 full-credit equivalents', unit:'Full-credit task equivalents / month', fmt:'count', desc:'Projected monthly rubric credit. Two half-credit attempts count as one equivalent. Actual completed tasks are unmeasured.', calc:'Estimated monthly API value ÷ API cost per attempt × mean rubric score', source:'frontier'},
  {id:'turns', short:'Coding turns', name:'Real T3 Code turns', unit:'Coding turns / month', fmt:'count', desc:'Estimated turns using observed T3 Code sessions repriced at API rates.', calc:'API value with resets ÷ measured API cost per turn', source:'t3'},
  {id:'ratio', short:'Cost per $1', name:'Subscription cost per $1 of API use', unit:'Subscription USD / API USD', fmt:'ratio', desc:'Lower is better. This uses the base allowance. Rows with zero or unpublished included API value have no cost-per-dollar estimate.', calc:'Monthly fee ÷ base API value used'},
  {id:'solveCost', short:'Cost per task', name:'Cost per score-adjusted task', unit:'Subscription USD / full-credit task equivalent', fmt:'ratio', desc:'Lower is better. Uses the same model effort and allowance as the score-adjusted FrontierCode view.', calc:'Monthly fee ÷ score-adjusted FrontierCode tasks', source:'frontier'},
  {id:'coding', short:'Coding score', name:'FrontierCode coding score', unit:'Mean rubric score', fmt:'percent', desc:'Artificial Analysis tested the listed models and reasoning settings on repository coding tasks.', calc:'Mean FrontierCode-AA 2.0 score at the displayed model and effort', source:'frontier'},
];
let capSort = ['high',-1];
let capacityPlanFilter = [];
let modelSort = ['name',1];
let exactModel = '';
let benchmarkSort = ['model',1];
let budgetPage = 0;
const budgetPageSize = 6;

const providerMarks = __ATLAS_MARKS__;
function providerMark(name) {
  const provider = /^(ChatGPT|OpenAI|GPT-)/i.test(name) ? 'openai'
    : /^(Claude|Anthropic|Opus)/i.test(name) ? 'claude'
    : /^(X \/ Cursor|Cursor)/i.test(name) ? 'cursor'
    : /^(xAI|Grok)/i.test(name) ? 'xai'
    : /^(GitHub)/i.test(name) ? 'github'
    : /^(Google|Gemini)/i.test(name) ? 'google' : '';
  const asset = providerMarks[provider];
  return asset?'<img class="provider-mark provider-'+provider+'" alt="" decoding="async" width="20" height="20" src="data:image/svg+xml;base64,'+asset+'">':'';
}

__ATLAS_CHART__
function includes(query,...parts) {
  const terms=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const str=parts.join(' ').toLowerCase();
  return terms.every(term=>str.includes(term));
}
__ATLAS_BUDGET__
function filterBudget() {
  budgetPage=0;
  renderBudgetExplorer();
}
function formatCapacity(r) {return shownRange(r.low,r.high,'money');}
const byAlpha = (x,y) => String(x).localeCompare(String(y),'en',{numeric:true});
function sortRows(rows, sort, value) {
  const [key,dir]=sort;
  return [...rows].sort((a,b)=>{
    const x=value(a,key),y=value(b,key);
    if(x==null) return y==null ? 0 : 1;
    if(y==null) return -1;
    return typeof x==='number' ? (x-y)*dir : byAlpha(x,y)*dir;
  });
}
function evidence(r) {
  const sources=withLinks(link(r.source,'Evidence'),r.methodSource!==r.source && link(r.methodSource,'Method'),r.planSource!==r.source && link(r.planSource,'Plan terms'));
  return '<b>'+esc(r.basis)+'</b><details class="inline"><summary>Scope and sources</summary><p>'+esc(r.method)+'</p><p>'+sources+'</p></details>';
}
function updateSortAria(attr,sort) {
  for(const button of document.querySelectorAll('button['+attr+']')) {
    const current=button.getAttribute(attr)===sort[0];
    if(current) button.parentElement.setAttribute('aria-sort',sort[1]===1?'ascending':'descending');
    else button.parentElement.removeAttribute('aria-sort');
  }
}
function renderCapacity() { renderGuideCapacity(); }
function renderCredits() {
  $('creditBody').innerHTML=data.credits.map(r=>{
    const amount = r.display || money(r.value);
    const replacement = r.unitRate ? '<small class="rate-period">'+money(r.value)+' at add-on rates</small>' : '';
    return '<tr><td class="name"><b class="record-primary">'+planNameLink(r.plan)+'</b></td><td class="num">'+fee(r.price)+'</td>'
      +'<td class="num" data-sort-value="'+esc(r.unitRate?'':r.value)+'"><b>'+esc(amount)+'</b>'+replacement+'</td>'
      +'<td class="more"><b>'+esc(r.kind)+'</b><br>'+esc(r.method)+'</td><td>'+withLinks(link(r.source,'Credit terms'),link(r.methodSource,'Method'))+'</td></tr>';
  }).join('');
  refreshMobileTable('creditBody');
}
function renderModels() {
  const route=$('modelRoute').value;
  const query=$('modelSearch').value;
  const filtered=data.models.filter(r=>(!route||r.routeKind===route)
    && (exactModel?modelKey(r.name)===exactModel:includes(query,r.name,r.effort,r.provider,r.routeLabel)));
  const ordered=sortRows(filtered,modelSort,(r,key)=>r[key]);
  const score=(n,src)=>n==null ? '—' : (link(src,int.format(n))||int.format(n));
  $('modelBody').innerHTML=ordered.map(r=>{
    const label=r.routeKind==='openrouter'?r.routeLabel:r.effort+' · '+(r.routeLabel||r.provider);
    const compareRoutes=r.routerSlug&&!exactModel?'<button type="button" class="catalog-compare route-compare" data-route-model="'+esc(r.name)+'" aria-label="Compare pricing routes for '+esc(r.name)+'">Routes</button>':'';
    const providerRates=link(r.rateSource,r.routeKind==='openrouter'?'Endpoint prices':'Provider rates');
    return '<tr><td class="name"><div class="model-identity"><span>'+modelNameLink(r.name,r.routerSlug)+'<small>'+esc(label)+'</small></span>'+compareRoutes+'</div></td>'
      +'<td class="num">'+priceRate(r.input)+'</td><td class="num">'+priceRate(r.cache)+'</td><td class="num">'+priceRate(r.output)+'</td>'
      +'<td class="num">'+score(r.aa,r.aaSource)+'</td><td class="num">'+score(r.arena,r.arenaSource)+'</td>'
      +'<td class="more"><details class="inline"><summary>Rate source</summary><p>'+providerRates+(r.ratesNote?' · '+esc(r.ratesNote):'')+'</p></details></td></tr>';
  }).join('') || '<tr><td colspan="7" class="empty">No matching model routes.</td></tr>';
  $('modelCount').textContent=ordered.length+' of '+data.models.length+' model rate rows.';
  updateSortAria('data-model-sort',modelSort);
  refreshMobileTable('modelBody');
}
function renderBenchmarkCosts() {
  const filtered=data.benchmarkCosts.filter(r=>includes($('benchmarkSearch').value,r.model,r.effort));
  const rows=sortRows(filtered,benchmarkSort,(r,key)=>r[key]);
  const linkedCost=(n,src)=>n==null ? '—' : link(src,measure(n));
  const indexScore=r=>r.aaScore==null?'—':link(r.aaSource,r.aaScore.toFixed(1));
  $('benchmarkBody').innerHTML=rows.map(r=>'<tr><td class="name">'+modelNameLink(r.model)+'<small>'+esc(r.effort)+'</small></td><td class="num">'+indexScore(r)+'</td><td class="num">'+linkedCost(r.aaTask,r.aaSource)+'</td><td class="num">'+linkedCost(r.fcTask,r.fcSource)+'</td><td class="num">'+(r.pass==null?'—':link(r.fcSource,r.pass.toFixed(1)+'%'))+'</td><td class="num">'+linkedCost(r.turnCost,r.turnSource)+'</td><td class="more">'+(r.sampleNote?'<details class="inline"><summary>Measurement notes</summary><p>'+esc(r.sampleNote)+'</p></details>':'—')+'</td></tr>').join('')||'<tr><td colspan="7" class="empty">No matching benchmark costs.</td></tr>';
  $('benchmarkTotal').textContent=' · '+data.benchmarkCosts.length+' configurations';
  $('benchmarkCount').textContent=rows.length+' of '+data.benchmarkCosts.length+' benchmark configurations.';
  updateSortAria('data-bench-sort',benchmarkSort);
  refreshMobileTable('benchmarkBody');
}
function renderCloud() {
  const rows=data.cloud.filter(([title,plans,host,workflow,billing])=>includes($('cloudSearch').value,title,plans,host,workflow,billing));
  $('cloudGrid').innerHTML=rows.map(([title,plans,host,workflow,billing,source,docs])=>'<details class="cloud-card"><summary><span><b>'+esc(title)+'</b><small>'+esc(host)+'</small></span></summary><div class="cloud-detail"><p class="plans">'+esc(plans)+'</p><p>'+esc(workflow)+'</p><p>'+esc(billing)+'</p><p>'+withLinks(link(source,'Plan terms'),link(docs,'Workflow docs'))+'</p></div></details>').join('')||'<p class="empty">No matching cloud agents.</p>';
}
function renderPlans() { renderGuideCatalog(); }

function configureMix(preferred) {
  const rows=preferred==='budget'
    ? [['DeepSeek V4.1 Flash','Max',60,100,2],['Kimi K3.1 Pro','Default',25,100,3],['Gemini 4 Hydrogen','High',15,100,2]]
    : [['GPT-6.2 Sol','High',50,100,2],['Gemini 4 Neon','High',30,100,3],['Kimi K3.1 Pro','Default',20,100,2]];
  const options=[...data.models].filter(r=>[r.input,r.cache,r.output].every(Number.isFinite)).sort((a,b)=>byAlpha(a.name,b.name));
  $('mixBody').innerHTML=rows.map(([name,effort,pct,input,output],i)=>{
    const choices=options.map(r=>'<option value="'+esc(r.id)+'"'+(r.name===name&&r.effort===effort?' selected':'')+'>'+esc(r.name+' · '+(r.routeKind==='openrouter'?r.routeLabel:r.effort))+'</option>').join('');
    return '<tr><td><select aria-label="Model and effort for row '+(i+1)+'" class="control model-pick">'+choices+'</select></td><td data-label="Share %"><input aria-label="Percent share for row '+(i+1)+'" class="control mix-share" type="number" min="0" max="100" value="'+pct+'"></td><td data-label="Input · M"><input aria-label="Millions of input tokens for row '+(i+1)+'" class="control mix-input" type="number" min="0" step="any" value="'+input+'"></td><td data-label="Output · M"><input aria-label="Millions of output tokens for row '+(i+1)+'" class="control mix-output-field" type="number" min="0" step="any" value="'+output+'"></td></tr>';
  }).join('');
  renderMix();
}
function safeNumber(el,max=Infinity) {return Math.max(0,Math.min(max,Number(el.value)||0));}
function renderMix() {
  const cached=safeNumber($('cacheMix'),100)/100;
  const budget=$('budgetMix').value.trim()===''?null:safeNumber($('budgetMix'));
  let total=0, sum=0;
  const notes=[];
  for(const tr of $('mixBody').rows) {
    const r=modelDb.get(tr.querySelector('.model-pick').value);
    if(!r) continue;
    const pct=safeNumber(tr.querySelector('.mix-share'),100);
    const input=safeNumber(tr.querySelector('.mix-input'));
    const output=safeNumber(tr.querySelector('.mix-output-field'));
    const contribution=pct/100*(input*((1-cached)*r.input+cached*r.cache)+output*r.output);
    total+=contribution;
    sum+=pct;
    if(pct) notes.push(link(r.rateSource,r.name+' '+r.effort)+' '+money(contribution));
  }
  const balanced=Math.abs(sum-100)<.001;
  $('mixTotal').textContent=balanced ? money(total)+'/mo' : '—';
  const budgetNote=$('mixBudget');
  budgetNote.hidden=balanced&&budget===null;
  budgetNote.textContent=balanced
    ? (budget===null?'':total===budget?'Matches the budget.':money(Math.abs(budget-total))+(total<budget?' below':' over')+' your '+money(budget)+' budget.')
    : 'Model shares total '+sum+'%. Set them to 100% to estimate the bill.';
  $('mixDetail').textContent='Input and output show a full month at each model’s intensity, then get weighted by its share. The starting mix and token counts are editable examples.';
  $('mixNotes').innerHTML=balanced?notes.join('<br>')+'<p>Uses the listed price bands. Cache writes, long-context premiums and hosted execution fees can add cost.</p>':'';
}

function renderMethods() {
  $('methods').innerHTML=data.methodology.map(({title,text,links})=>
    '<div><h3>'+esc(title)+'</h3><p>'+esc(text)+'</p><p>'+withLinks(...links.map(ref=>link(ref.url||data.sources[ref.source],ref.label)))+'</p></div>').join('');
}

$('findHostedBudget').addEventListener('click',()=>{
  $('budgetQuery').value='';
  $('budgetMax').value='';
  $('budgetProvider').value='';
  updateBudgetModels();
  $('budgetModel').value='';
  $('budgetPublished').checked=false;
  $('budgetHosted').checked=true;
  filterBudget();
});
for(const id of ['budgetQuery','budgetMax','budgetMetric','budgetModel','budgetPublished','budgetHosted']) {
  $(id).addEventListener(id==='budgetQuery'||id==='budgetMax'?'input':'change',filterBudget);
}
for(const [id,change] of [['budgetPrev',-1],['budgetNext',1]]) $(id).addEventListener('click',()=>{
  budgetPage+=change;
  renderBudgetExplorer();
  const results=$('budgetExplorerRows');
  const first=results.querySelector('a');
  first?.focus({preventScroll:true});
  results.scrollIntoView({block:'nearest'});
});
$('capSearch').addEventListener('input',()=>{capacityPlanFilter=[];renderCapacity()});
for(const id of ['capType','capCloud','capCurrent']) $(id).addEventListener('change',renderCapacity);
$('modelSearch').addEventListener('input',()=>{exactModel='';renderModels()});
$('modelRoute').addEventListener('change',renderModels);
$('modelBody').addEventListener('click',event=>{
  const button=event.target.closest('[data-route-model]');
  if(!button) return;
  exactModel=modelKey(button.dataset.routeModel);
  $('modelSearch').value=button.dataset.routeModel;
  $('modelRoute').value='';
  renderModels();
  $('modelSearch').focus({preventScroll:true});
});
$('benchmarkSearch').addEventListener('input',renderBenchmarkCosts);
$('cloudSearch').addEventListener('input',renderCloud);
for(const id of ['planSearch','planCategory','planCloud','planValued']) $(id).addEventListener(id==='planSearch'?'input':'change',renderPlans);
for(const button of document.querySelectorAll('[data-sort]')) button.addEventListener('click',()=>{
  const key=button.dataset.sort;
  capSort=[key,capSort[0]===key ? -capSort[1] : key==='high'?-1:1];
  renderCapacity();
});
for(const button of document.querySelectorAll('[data-model-sort]')) button.addEventListener('click',()=>{
  const key=button.dataset.modelSort;
  modelSort=[key,modelSort[0]===key ? -modelSort[1] : key==='aa'||key==='arena'?-1:1];
  renderModels();
});
for(const button of document.querySelectorAll('[data-bench-sort]')) button.addEventListener('click',()=>{
  const key=button.dataset.benchSort;
  benchmarkSort=[key,benchmarkSort[0]===key?-benchmarkSort[1]:['aaScore','pass'].includes(key)?-1:1];
  renderBenchmarkCosts();
});
$('mixBody').addEventListener('input',renderMix);
$('budgetMix').addEventListener('input',renderMix);
$('cacheMix').addEventListener('input',renderMix);
$('generalMix').addEventListener('click',()=>configureMix('mixed'));
$('kimiMix').addEventListener('click',()=>configureMix('budget'));
__ATLAS_NAVIGATION__
__ATLAS_COMPARATOR__
const themeButtons = Array.from($('themeControl').querySelectorAll('[data-theme-option]'));
function updateThemeButtons() {
  for(const button of themeButtons) button.setAttribute('aria-pressed',String(button.dataset.themeOption===guideTheme.preference));
}
$('themeControl').addEventListener('click',event=>{
  const option=event.target.closest('[data-theme-option]')?.dataset.themeOption;
  if(!option) return;
  guideTheme.set(option);
  updateThemeButtons();
});
$('openDockPicker').addEventListener('click',()=>openComparePicker());
updateThemeButtons();
setupMobileTables();
$('benchBody').innerHTML=data.benchRows.map(([name,harness,score,src])=>'<tr><td>'+modelNameLink(name,data.openRouterSlugs[modelKey(name.split(' · ')[0])])+'</td><td>'+esc(harness)+'</td><td class="num">'+score.toFixed(1)+'%</td><td>'+link(src,src.includes('/models/')?'Model card':'Leaderboard')+'</td></tr>').join('');
refreshMobileTable('benchBody');
function renderRepositoryRuns() {
  const id=$('repositoryBenchmark').value;
  const method=id==='ramp'?'500 tasks per model using the provider’s coding agent.':'113 tasks in mini-swe-agent. Pass@1 counts successful attempts across repeated runs.';
  $('repositoryMethod').innerHTML=method+' '+link(data.sources[id],'Leaderboard')+(id==='ramp'?' · '+link(data.sources.rampResults,'Per-task results'):'');
  $('repositoryBody').innerHTML=data[id].map(r=>'<tr><td>'+modelNameLink(r.model)+'</td><td>'+esc(r.effort)+'</td><td>'+esc(r.harness)+'</td><td>'
    +(100*r.passed/r.attempts).toFixed(1)+'%<small>'+r.passed+' / '+r.attempts+' attempts</small></td><td>'+measure(r.costPerAttempt)+'</td></tr>').join('');
  refreshMobileTable('repositoryBody');
}
$('repositoryBenchmark').addEventListener('change',renderRepositoryRuns);
renderRepositoryRuns();
$('planCategory').insertAdjacentHTML('beforeend',distinct(data.catalog.map(r=>r.cat)).sort(byAlpha).map(c=>'<option>'+esc(c)+'</option>').join(''));
renderBudgetExplorer();
renderCapacity();
renderCredits();
renderModels();
renderBenchmarkCosts();
configureMix('mixed');
renderCloud();
renderPlans();
renderMethods();
