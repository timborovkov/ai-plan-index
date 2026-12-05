// This small bootstrap runs before either the application module or its dataset arrives.
const root = document.documentElement;
const workspace = document.querySelector('main');
const params = new URLSearchParams(location.search);
const section = root.dataset.section;
const dialog = document.getElementById('planCompareDialog');
const status = document.getElementById('loadStatus');
const pendingInputs = document.querySelectorAll('main :is(button,input,select), #scoreOptions, .comparison-dock button, #planCompareDialog :is(.filters,.dialog-presets)');
for (const input of pendingInputs) input.inert = true;
workspace.setAttribute('aria-busy','true');

const chartRail = document.getElementById('chartRail');
if (section==='compare') {
  document.getElementById('featuredChart').append(document.getElementById('usage-chart'));
  chartRail.hidden = true;
  const figure=params.get('figure')==='values'?'values':'score';
  document.getElementById('comparisonSpread').dataset.figure=figure;
  document.getElementById('showScorePlot').setAttribute('aria-pressed',String(figure==='score'));
  document.getElementById('showValues').setAttribute('aria-pressed',String(figure==='values'));
  // Keep real form defaults untouched: URL restoration snapshots them after data loads.
  // Only the temporary, noninteractive display reflects the requested comparison.
  const metric=params.get('x')==='multiple'?'value':params.get('x')||'subscriptionCost';
  for (const [id,key,fallback] of [['plotBenchmark','benchmark','Loading benchmarks…'],['plotValue','x','Subscription cost per task (log)']]) {
    const select=document.getElementById(id);
    const value=id==='plotValue'?metric:params.get(key);
    const option=[...select.options].find(option=>option.value===value);
    const display=document.createElement('span');
    display.className='sk-field-value';
    display.setAttribute('data-skeleton','');
    display.setAttribute('aria-hidden','true');
    display.textContent=option?.textContent||fallback;
    select.after(display);
  }
  document.getElementById('plotScale').hidden=metric==='subscriptionCost';
  document.getElementById('costScaleNote').hidden=metric!=='subscriptionCost';
  document.getElementById('scoreSettingsSummary').textContent='Loading assumptions…';
  const count=params.has('plans')?Math.min(6,new Set(params.getAll('plans').filter(Boolean)).size):4;
  for (const selector of ['.sk-plan-list','.sk-legend']) {
    const list=document.querySelector(selector);
    const template=list.firstElementChild.cloneNode(true);
    list.replaceChildren(...Array.from({length:count},()=>template.cloneNode(true)));
  }
} else {
  const hasRail=['plans','allowances'].includes(section);
  document.querySelector('.workspace-columns').dataset.chartFloating=String(hasRail);
  chartRail.hidden=!hasRail;
}
const navRoute=section==='models'?'rates':section;
for (const anchor of document.querySelectorAll('.section-tabs a,#moreViews nav a')) {
  if (anchor.dataset.route===navRoute) anchor.setAttribute('aria-current','page');
  else anchor.removeAttribute('aria-current');
}
document.getElementById('moreViews').dataset.current=String(!!document.querySelector('#moreViews [aria-current]'));
if (section==='plans') {
  const rankings=params.get('view')==='workloads';
  document.getElementById('planCatalog').hidden=rankings;
  document.getElementById('workloadRankings').hidden=!rankings;
  document.querySelector('#planViews [aria-controls="'+(rankings?'workloadRankings':'planCatalog')+'"]').setAttribute('aria-current','page');
}
if (section==='models') {
  const panels={overview:'overviewPanel',rates:'tokenPanel',costs:'benchmarkPanel',terminal:'terminalPanel',repository:'repositoryPanel'};
  const view=params.get('view');
  const panel=Object.hasOwn(panels,view)?panels[view]:['modelSearch','modelRoute','rateSort','exactModel'].some(key=>params.has(key))?panels.rates:panels.overview;
  for (const el of document.querySelectorAll('#rates .subview')) el.hidden=el.id!==panel;
}
if (params.has('picker')) {
  dialog.setAttribute('aria-busy','true');
  dialog.showModal();
  dialog.addEventListener('close',()=>{
    if (root.dataset.load!=='pending') return;
    const url=new URL(location.href);
    url.searchParams.delete('picker');
    history.replaceState(null,'',url);
  },{once:true});
}
status.textContent='Loading plan data…';

import(new URL(root.dataset.root+'app.js',location.href).href).then(()=>{
  for (const input of pendingInputs) input.inert=false;
  workspace.removeAttribute('aria-busy');
  dialog.removeAttribute('aria-busy');
  root.removeAttribute('data-load');
  root.removeAttribute('data-loading-figure');
  status.textContent='';
}).catch(error=>{
  console.error(error);
  root.dataset.load='error';
  if (dialog.open) dialog.close();
  workspace.removeAttribute('aria-busy');
  dialog.removeAttribute('aria-busy');
  status.textContent='';
  document.getElementById('loadError').hidden=false;
});
