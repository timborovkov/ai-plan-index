// Defaults come from a fully initialized page. Only share values that changed.
function setupSharedState() {
  const fields = new Map();
  function field(key, read, write) {
    fields.set(key, { read, write, initial: String(read()) });
  }
  function control(key, el, refresh) {
    const checkbox = el.type === 'checkbox';
    field(key, () => checkbox ? Number(el.checked) : el.value, value => {
      if (el.options && !Array.from(el.options).some(o => o.value === value)) return;
      if (checkbox) el.checked = value === '1';
      else {
        const previous = el.value;
        el.value = value;
        if (!el.validity?.valid) el.value = previous;
      }
      refresh?.();
    });
  }
  field('plans', () => JSON.stringify(comparedPlans), names => {
    const valid = names.filter(name => planByName.has(name));
    setComparedPlans(valid);
  });
  field('metric', () => stages[usageMetric].id, value => {
    const index = stages.findIndex(stage => stage.id === value);
    if (index >= 0) usageMetric = index;
  });
  const ids = ['showLevels','allowEffortEstimates','plotScale','plotBenchmark','plotValue','useShare','useTaskResets','budgetMax','budgetProvider','budgetModel',
    'budgetPublished','budgetMetric','capSearch','capType','capCloud','capCurrent','modelSearch','modelRoute',
    'benchmarkSearch','repositoryBenchmark','cloudSearch','planSearch','planCategory','planCloud','budgetMix','cacheMix',
    'compareSearch','compareSort','compareHosted'];
  const aliases = {plotBenchmark:'benchmark',plotValue:'x',useShare:'use',useTaskResets:'resets'};
  for (const id of ids) control(aliases[id] || id, $(id), id === 'budgetProvider' ? updateBudgetModels : undefined);
  field('direction', () => $('budgetDirection').value, value => {
    if (['asc','desc'].includes(value)) $('budgetDirection').value = value;
  });
  field('figure', () => $('comparisonSpread').dataset.figure, value => {
    if (['values','score'].includes(value)) showComparisonFigure(value);
  });
  field('exactModel', () => exactModel, value => { exactModel = value; });
  field('allowancePlan', () => capacityPlanFilter.join('|'), value => { capacityPlanFilter = value.split('|').filter(Boolean); });
  field('usageScenarios',()=>JSON.stringify([...monthlyValueChoices]),value=>{
    try { value=JSON.parse(value); } catch { return; }
    if(!Array.isArray(value)) return;
    monthlyValueChoices.clear();
    for(const entry of value) if(Array.isArray(entry)&&entry.length===2&&planByName.has(entry[0])&&typeof entry[1]==='string') monthlyValueChoices.set(entry[0],entry[1]);
  });
  field('rank',()=>scoreRank,value=>{if(['score','cost','fee'].includes(value)) scoreRank=value;});
  field('point', () => scoreSelection || '', value => { scoreSelection = value; });
  field('highlights',()=>scoreHighlights===null?'':JSON.stringify([...scoreHighlights.values()]),restoreScoreHighlights);
  field('focus',()=>scoreFocus,value=>{scoreFocus=value;});
  field('runs', () => JSON.stringify(comparedPlans.filter(name=>scoreChoices.has(name))
    .map(name=>{const choice=scoreChoices.get(name);return [name,choice.model,choice.effort]})), restoreScoreChoices);
  function sort(key, read, write, keys) {
    field(key, () => read().join(':'), value => {
      const [column,direction] = value.split(':');
      const match = keys.find(k => String(k) === column);
      if (match !== undefined && ['1','-1'].includes(direction)) write([match,Number(direction)]);
    });
  }
  for (const [key,read,write,attr] of [
    ['rateSort',()=>modelSort,v=>{modelSort=v},'data-model-sort'],
    ['costSort',()=>benchmarkSort,v=>{benchmarkSort=v},'data-bench-sort'],
    ['allowanceSort',()=>capSort,v=>{capSort=v},'data-sort'],
  ]) sort(key,read,write,[...document.querySelectorAll('['+attr+']')].map(el=>el.getAttribute(attr)));
  for (const [id,{plain}] of mobileTableStates) {
    if (!plain) continue;
    const key = id.replace(/Body$/,'');
    sort(key+'Sort',()=>plain.sort,v=>{plain.sort=v},plain.config.columns);
    if (plain.search) control(key+'Query',plain.search);
  }
  const mixRows = [...$('mixBody').rows].map((_,index)=>index);
  for (const i of mixRows) {
    for (const [key,cls] of [['model','model-pick'],['share','mix-share'],['input','mix-input'],['output','mix-output-field']]) {
      // Presets replace the row elements.
      const input = () => $('mixBody').rows[i].querySelector('.'+cls);
      field(key+(i+1),()=>input().value,value=>{
        const el=input();
        if (el.options && !Array.from(el.options).some(o=>o.value===value)) return;
        const old=el.value;
        el.value=value;
        if (!el.validity.valid) el.value=old;
      });
    }
  }
  const params = new URLSearchParams(location.search);
  const canonicalPlan = name => Object.hasOwn(data.planAliases,name) ? data.planAliases[name] : name;
  for (const key of ['plans','planSearch','capSearch','compareSearch','budgetQuery','allowancePlan']) {
    if (!params.has(key)) continue;
    const values=params.getAll(key);
    params.delete(key);
    for (const value of values) params.append(key,key==='allowancePlan' ? value.split('|').map(canonicalPlan).join('|') : canonicalPlan(value));
  }
  if (params.get('budgetProvider')==='X / Cursor') params.set('budgetProvider','Grok');
  const oldBudget=['budget','deepseek'].includes(location.hash.slice(1)) || params.get('view')==='workloads';
  for (const [oldKey,key] of [['budgetQuery','planSearch'],['budgetHosted','planCloud']]) {
    if (oldBudget && params.has(oldKey)) params.set(key,params.get(oldKey));
  }
  // Older comparison links used API value divided by the monthly fee.
  if (params.get('x')==='multiple') params.set('x','value');
  if (params.get('budgetMetric')==='multiple') params.set('budgetMetric','value');
  if (params.get('metric')==='ratio') params.set('metric','base');
  for (const [key,f] of fields) {
    if (!params.has(key)) continue;
    f.write(key==='plans' ? params.getAll(key) : params.get(key));
  }
  if(!params.has('highlights')) scoreHighlights=null;
  if(!params.has('focus')) scoreFocus='';
  share = Number($('useShare').value)/100;
  usageIncludesResets = $('useTaskResets').checked;
  if(!params.has('benchmark')) $('plotBenchmark').value=broadestBenchmark(comparedPlans.map(name=>planByName.get(name)).filter(Boolean),$('plotValue').value);
  renderChart(); renderBudgetExplorer(); renderCapacity(); renderModels(); renderPlans();
  renderBenchmarkCosts(); renderRepositoryRuns(); renderCloud(); renderMix();
  for (const state of mobileTableStates.values()) if (state.plain) updatePlainGuideTable(state);
  if (params.has('picker')) { $('planCompareDialog').showModal(); renderComparePicker(); }
  function serialize() {
    const result=new URLSearchParams();
    for (const [key,f] of fields) {
      const value=String(f.read());
      if (value===f.initial&&key!=='benchmark') continue;
      if (key==='plans') {
        for (const name of comparedPlans.length?comparedPlans:['']) result.append('plans',name);
      } else result.set(key,value);
    }
    if ($('planCompareDialog').open) result.set('picker','1');
    return result;
  }
  return serialize;
}
