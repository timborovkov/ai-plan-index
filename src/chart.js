let share = 1;
let usageMetric = stages.findIndex(stage => stage.id === 'base');
let usageIncludesResets = false;

const usageEvidenceLabels = { aa: 'Artificial Analysis Index', frontier: 'FrontierCode', t3: 'T3 Code' };
const usageTickPositions = [0, 25, 50, 75, 100];
const comparisonEvidencePriority = row => row.id === 'sol' ? -1
  : row.historicalSnapshot ? 3 : row.category === 'published' ? 0 : row.category === 'observed' ? 1 : 2;

function frontierKey(model, effort) {
  return modelKey(model.replace(/^Claude\s+/i,''))+'/'+effort.toLowerCase();
}

const estimateCount = new Intl.NumberFormat('en-US',{maximumSignificantDigits:2});
const chartEfforts=['Low','Medium','High','Xhigh','Max','Default','Non-reasoning','None','Max + fallback'];
let chartEffort = 'High';
let requestedUsageEffort='auto';
$('usageEffort').add(new Option('Auto','auto'));
for(const select of [$('usageEffort'), $('plotEffort')]) {
  for(const effort of chartEfforts) select.add(new Option(effort,effort));
  select.value=chartEffort;
  select.addEventListener('change',()=>{
    if(select===$('usageEffort') && stages[usageMetric].source) requestedUsageEffort=select.value;
    if(select.value!=='auto') {
      chartEffort=select.value;
      $('plotEffort').value=chartEffort;
    }
    renderChart();
  });
}
function ratioOf(row) {
  return row.price != null && row.high > 0 ? row.price / row.high / share : null;
}

function shownRange(low, high, format) {
  if (!Number.isFinite(low) || !Number.isFinite(high)) return '—';
  const start = formats[format](low);
  const end = formats[format](high);
  return start === end ? start : start + '–' + end;
}

function allowanceMatches(row, effort) {
  return Boolean(row && (row.fixedAllowance || (effort && row.sampleEffort===effort)));
}
function planAllowanceRows(name) {
  const alias = name==='Google AI Ultra 20×'?'Google AI Ultra':null;
  return data.capacity.filter(row=>(row.plan===name || row.plan===alias)&&!row.metered);
}
function allowanceGap(row,effort) {
  const samples=planAllowanceRows(row.plan).filter(r=>r.low>0&&(!r.historicalSnapshot||r.id==='sol'));
  const efforts=chartEfforts.filter(level=>samples.some(r=>r.sampleEffort===level));
  const coverage=efforts.length?'plan estimates at '+efforts.join(' and '):'sample effort unreported';
  return effort+' quota unverified · '+coverage;
}
// Only named models from the plan's own listing may supply a score-only fallback.
const listedBenchModels=[...new Set([...data.benchmarkCosts,...data.ramp,...data.deepswe].map(r=>r.model))].sort((a,b)=>b.length-a.length);
function listedScoreRows(plan) {
  const listing=plan.models.toLowerCase();
  return listedBenchModels.filter(model=>{
    const name=model.toLowerCase().replace(/^claude /,'');
    const index=listing.indexOf(name);
    if(index<0 || (index>0 && /[a-z0-9.-]/.test(listing[index-1]))) return false;
    return /^(?:$|[,;/]| and | in | on | with | under | via | \/ )/.test(listing.slice(index+name.length));
  }).map(model=>({plan:plan.name,workloadModel:model,model,source:plan.feature||plan.src,
    basis:'Plan listing · allowance unverified',category:'unknown',listing:plan.models}));
}

function comparisonCandidates(plan, includeResets=false) {
  const allowance=planAllowanceRows(plan.name).filter(r=>!r.historicalSnapshot||r.id==='sol'||includeResets);
  const meteredModels=plan.metered?data.capacity.filter(r=>r.plan===plan.name&&r.metered)
    .map(r=>({plan:r.plan,model:r.model,workloadModel:r.workloadModel,source:r.planSource,basis:'Pay as you go'})):[];
  return [...allowance,...meteredModels,...listedScoreRows(plan)];
}
function comparisonRow(plan, coverage, includeResets=false, effort=chartEffort, candidates=comparisonCandidates(plan,includeResets)) {
  // Coverage is based on the selected metric, never on the size of a score or quota.
  const ranked=candidates.map(row=>({row,coverage:coverage(row)}));
  ranked.sort((a,b)=>b.coverage-a.coverage
    || Number(allowanceMatches(b.row,effort))-Number(allowanceMatches(a.row,effort))
    || (includeResets?Number(b.row.reset>0)-Number(a.row.reset>0):0)
    || Number(b.row.low>0)-Number(a.row.low>0)
    || comparisonEvidencePriority(a.row)-comparisonEvidencePriority(b.row));
  return ranked[0]?.row;
}

function usageChartValues(plan, row, metric, coding, effort) {
  const missing = [null, null, 0];
  if (metric === 'price') return plan.metered ? missing : [plan.price, plan.price, 0];
  if (metric === 'coding') return Number.isFinite(coding?.pass) ? [coding.pass, coding.pass, 0] : missing;
  if (row?.low == null || row.high == null) return missing;

  const low = row.low * share;
  const high = row.high * share;
  const reset = (row.reset || 0) * share;
  if (metric === 'base') return [low, high, 0];
  if (metric === 'reset') return [low + reset, high + reset, reset];

  const priced = !plan.metered && plan.price != null;
  if (metric === 'ratio') return priced && low > 0 ? [plan.price / high, plan.price / low, 0] : missing;
  if (metric === 'solveCost' && !priced) return missing;

  if(!allowanceMatches(row,effort)||!coding||row.taskCostComparable===false) return missing;
  if(metric==='solved'&&coding.pass===0&&coding.fcTask>0) return [0,0,0];
  const scoreAdjusted = coding.pass>0 ? coding.fcTask/(coding.pass/100) : null;
  const divisor = { aa: coding.aaTask, frontier: coding.fcTask, solved: scoreAdjusted, solveCost: scoreAdjusted, turns: coding.turnCost }[metric];
  if (!Number.isFinite(divisor) || divisor <= 0 || high <= 0) return missing;
  const extra = usageIncludesResets ? reset : 0;
  if (metric === 'solveCost') {
    return low + extra > 0
      ? [plan.price * divisor / (high + extra), plan.price * divisor / (low + extra), 0]
      : missing;
  }
  return [(low + extra) / divisor, (high + extra) / divisor, extra / divisor];
}

function usageAxisMaximum(value) {
  const exponent = 10 ** Math.floor(Math.log10(value));
  const rounded = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(factor => factor * exponent >= value);
  return rounded * exponent;
}

function usageAxisLabel(value, format) {
  if (format==='percent') return int.format(value)+'%';
  if (!value) return '0';
  if (format === 'ratio' && value < 1) return Number((value * 100).toPrecision(2)) + '¢';
  if (value >= 1000) return (format === 'count' ? '' : '$') + Number((value / 1000).toFixed(2)) + 'k';
  return format === 'count' ? int.format(value) : money(Number(value.toPrecision(3)));
}

function usageChartEvidence(plan, row, metric, available, coding, level) {
  if (metric==='coding') return Number.isFinite(coding?.pass) ? [coding.effort+' effort',coding.fcSource,'FrontierCode']
    : ['No score at '+level+' effort',data.sources.frontier,'FrontierCode'];
  if (!available) {
    const credits=metric==='base'&&row?.display&&data.credits.find(item=>item.plan===plan.name&&item.unitRate);
    if(credits) return [money(credits.value)+' at add-on rates · API conversion unpublished',credits.source,'Credit terms'];
    if(row?.low>0&&!allowanceMatches(row,level)&&!['price','base','ratio','reset'].includes(metric))
      return [allowanceGap(row,level),row.source,'Allowance evidence'];
    const label = plan.metered ? 'Metered API' : metric === 'price' ? 'Check provider price'
      : !row ? 'No verified allowance' : row.low == null || row.high == null ? row.basis || 'Allowance unpublished' : row.taskCostComparable===false?'Allowance uses different API rates':'No matching cost at '+level+' effort';
    return [label, plan.src, 'Plan terms'];
  }
  if (metric === 'price') {
    return [plan.billingUnit === 'seat' ? 'Per seat' : 'Listed monthly fee', plan.src, 'Plan terms'];
  }

  const effort = ' · ' + level;
  switch (metric) {
    case 'reset':
      return row.reset
        ? ['+' + moneyRounded(row.reset * share) + ' in observed resets', row.resetSource || row.source, 'Evidence']
        : ['Base allowance', row.source, 'Evidence'];
    case 'aa':
      if (coding?.aaTask) return [measure(coding?.aaTask) + ' API / task' + effort, coding?.aaSource || row.source, 'Evidence'];
      break;
    case 'frontier':
      if (coding?.fcTask) return [measure(coding.fcTask) + ' / attempt' + effort, coding.aaSource || coding.fcSource || row.source, 'Evidence'];
      break;
    case 'solved':
    case 'solveCost':
      if (Number.isFinite(coding?.pass)) return [int.format(coding.pass) + '% benchmark score' + effort, coding?.fcSource || row.source, 'Evidence'];
      break;
    case 'turns':
      if (coding?.turnCost) return [measure(coding?.turnCost) + ' API / turn' + effort, coding?.turnSource || row.source, 'Evidence'];
      break;
  }
  const basis = row.id === 'sol' ? 'Scaled from Pro 100 · Nov 27' : row.historicalSnapshot ? 'Historical estimate' : row.basis || 'Estimated usage';
  return [basis+(row.sampleEffort?' · '+row.sampleEffort+' allowance':''), row.source, 'Evidence'];
}

function usageChartMark(low, high, reset, maximum, color) {
  if (!Number.isFinite(high)) return '<div class="chart-mark is-unavailable" aria-hidden="true"></div>';
  const fill = maximum > 0 ? high / maximum * 100 : 0;
  const range = high > 0 ? (high - low) / high * 100 : 0;
  const extra = high > 0 ? reset / high * 100 : 0;
  const hatch = range > 0
    ? '<span class="chart-hatch" style="width:' + range + '%;inset-inline-end:' + extra + '%"></span>' : '';
  const supplement = extra > 0
    ? '<span class="chart-hatch chart-reset" style="width:' + extra + '%"></span>' : '';
  return '<div class="chart-mark" aria-hidden="true"><div class="chart-track"><span class="chart-fill" style="--bar-width:'
    + fill + '%;--bar-color:' + color + ';">' + hatch + supplement + '</span></div></div>';
}

const chartPalette = ['slate','rust','blue','teal','ochre','plum'];
function planInk(name) {
  const family = /^(ChatGPT|OpenAI)/i.test(name) ? 'slate'
    : /^(Claude|Anthropic)/i.test(name) ? 'rust'
    : /^Google/i.test(name) ? 'blue'
    : /^(X \/ Cursor|Cursor|Grok|xAI)/i.test(name) ? 'teal' : null;
  const hash = Array.from(name).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  return 'var(--series-'+(family || chartPalette[hash % chartPalette.length])+')';
}

let scoreSelection = '';
let scorePoints = [];
const scoreFigure = $('scoreFigure');
const repositoryRuns = Object.fromEntries(['ramp','deepswe'].map(name=>[
  name, new Map(data[name].map(run=>[frontierKey(run.model,run.effort),run]))
]));
const plotEvaluations = {
  ramp: {name:'Ramp SWE-Bench v2.1', axis:'Ramp task pass rate', unit:'resolved tasks', source:data.sources.ramp},
  deepswe: {name:'DeepSWE v1.1', axis:'DeepSWE pass@1', unit:'resolved tasks', source:data.sources.deepswe},
  frontier: {name:'FrontierCode-AA 2.0', axis:'Repository coding score', unit:'full-credit task equivalents', source:data.sources.frontierBenchmark},
  terminal: {name:'Terminal-Bench 4.1', axis:'Trials resolved', unit:'resolved tasks', source:data.sources.terminalSource},
  intelligence: {name:'AA Intelligence Index', axis:'Intelligence Index points', unit:'weighted task attempts', source:data.sources.aa},
};
const plotNumber = new Intl.NumberFormat('en-US',{maximumSignificantDigits:3});
function plotScore(item, evaluation) {
  if(repositoryRuns[evaluation]) {
    const run=repositoryRuns[evaluation].get(frontierKey(item.model,item.effort));
    return run ? {score:100*run.passed/run.attempts,source:plotEvaluations[evaluation].source,
      context:run.harness,cost:run.costPerAttempt} : {};
  }
  if(evaluation==='terminal') return {score:item.resolved,source:item.terminal?.source,context:item.terminal?.harness,cost:item.terminal?.costPerTrial};
  if(evaluation==='intelligence') return {score:item.intelligence,source:item.benchmark?.aaSource,cost:item.benchmark?.aaTask};
  return {score:item.benchmark?.pass,source:item.benchmark?.fcSource,cost:item.benchmark?.fcTask};
}
function plotAmounts(item,evaluation,metric,price) {
  if(metric==='attemptCost') {
    const {cost}=plotScore(item,evaluation);
    return Number.isFinite(cost)&&cost>0?[cost,cost]:null;
  }
  if(metric==='value') return item.value;
  if(metric==='multiple') return item.value&&price>0?item.value.map(value=>value/price):null;
  if(metric==='fee') return Number.isFinite(price)?[price,price]:null;
  if(!allowanceMatches(item.row,item.effort)||!item.value||item.row.taskCostComparable===false) return null;
  const {cost,score}=plotScore(item,evaluation);
  if(!(cost>0)||!Number.isFinite(score)) return null;
  const weight=evaluation==='intelligence'?1:score/100;
  const tasks=item.value.map(value=>value*weight/cost);
  if(metric==='tasks') return tasks;
  return price>0&&tasks?tasks.map(n=>n/price):null;
}
function allowanceEffortLabel(row) {
  if(row.fixedAllowance) return 'Fixed dollar allowance';
  if(row.sampleEffort) return row.sampleEffort+' effort';
  return row.valueEffortDescription||'Effort unreported';
}
function plotAxis(metric,unit) {
  if(metric==='attemptCost') return {label:'API cost per benchmark attempt',format:n=>n===0?'$0':measure(n)};
  if(metric==='value') return {label:'Estimated monthly API value',format:money};
  if(metric==='fee') return {label:'Monthly plan fee',format:money};
  if(metric==='multiple') return {label:'API value per $1 paid',format:n=>plotNumber.format(n)+'×'};
  return {label:'Estimated '+unit+(metric==='perDollar'?' per $1 paid':' per month'),format:n=>plotNumber.format(n)};
}
for(const select of [$('plotBenchmark'),$('plotValue')]) select.addEventListener('change',()=>renderChart());

// Keep the data marks at their exact coordinates. Only their text labels move.
function positionScoreLabels() {
  const area = scoreFigure.querySelector('.score-area');
  if (!area?.clientWidth) return;
  const occupied = [];
  for (const label of area.querySelectorAll('.score-label')) {
    const dot = label.parentElement;
    const x = dot.offsetLeft, y = dot.offsetTop;
    const w = label.offsetWidth, h = label.offsetHeight;
    const preferRight = x+w+12 < area.clientWidth;
    const offsets = preferRight ? [10,-w-10] : [-w-10,10];
    const candidates = [0,-1,1,-2,2,-3,3,-4,4].flatMap(step=>offsets.map(dx=>({
      left: Math.max(0, Math.min(area.clientWidth-w, x+dx)),
      top: Math.max(-6, Math.min(area.clientHeight-h+6, y-h/2+step*(h+2))),
    })));
    const {left,top} = candidates.find(({left,top})=>occupied.every(b=>
      left+w<=b.left || left>=b.right || top+h+1<=b.top || top>=b.bottom+1)) || candidates[0];
    occupied.push({left,right:left+w,top,bottom:top+h});
    label.style.left = (left-x)+'px';
    label.style.top = (top-y)+'px';
  }
}
new ResizeObserver(positionScoreLabels).observe(scoreFigure);
document.fonts.ready.then(positionScoreLabels);

function selectScorePoint(name) {
  const point = scorePoints.find(p=>p.plan.name===name);
  if (!point) return;
  scoreSelection = name;
  for (const label of scoreFigure.querySelectorAll('.score-label')) {
    label.setAttribute('aria-pressed',String(label.dataset.scorePlan===name));
    label.parentElement.classList.toggle('active',label.dataset.scorePlan===name);
  }
  $('scoreReadout').innerHTML = '<b>'+esc(point.plan.name)+'</b> · '+esc([point.model,point.effort+' benchmark',point.context].filter(Boolean).join(' · '))
    +' · '+link(point.source,point.scoreText)+' · '+link(point.valueSource,point.amountText+(point.valueEffort?' · '+point.valueEffort:''))+(point.tierNote?' · '+esc(point.tierNote):'')+' · '+point.turnCost;
}
scoreFigure.addEventListener('click',event=>{
  const mark=event.target.closest('[data-score-plan]');
  if (mark) selectScorePoint(mark.dataset.scorePlan);
  const effortButton=event.target.closest('[data-compare-effort]');
  if(effortButton) {
    $('plotEffort').value=effortButton.dataset.compareEffort;
    $('plotEffort').dispatchEvent(new Event('change'));
    $('plotEffort').focus();
  }
  if(event.target.closest('[data-compare-fees]')) {
    $('plotValue').value='fee';
    renderChart();
    $('plotValue').focus();
  }
});

function t3TurnCost(coding,effort) {
  const cost=Number.isFinite(coding?.turnCost)
    ? link(coding.turnSource,'T3 '+measure(coding.turnCost)+'/turn')
    : 'T3 cost/turn unavailable';
  return cost+' · '+esc(effort);
}

function renderScoreFigure(plans, workloads=new Map()) {
  const evaluation=$('plotBenchmark').value, metric=$('plotValue').value;
  const definition=plotEvaluations[evaluation], axis=plotAxis(metric,definition.unit);
  const showsAllowance=metric==='multiple'||metric==='value';
  const suffix=evaluation==='intelligence'?' pts':'%';
  const titleValue=$('plotValue').selectedOptions[0].text;
  $('scoreFigureTitle').textContent=(evaluation==='intelligence'?'Intelligence':evaluation==='frontier'?'Coding score':definition.axis)+' vs. '+(metric==='value'?'API value':metric==='multiple'?axis.label:metric==='attemptCost'?'API cost per attempt':titleValue.toLowerCase());
  scorePoints = [];
  const incomplete=[];
  // Keep the model displayed in the plan row when the selected repository benchmark has no run for it.
  function candidatesFor(plan) {
    const model=repositoryRuns[evaluation] && workloads.get(plan.name);
    return comparisonCandidates(plan).filter(r=>!model || frontierKey(r.workloadModel,chartEffort)===frontierKey(model,chartEffort));
  }
  for(const plan of plans) {
    const candidates=candidatesFor(plan);
    const row=comparisonRow(plan,candidate=>{
      const scenario=budgetScenario(candidate,chartEffort);
      const score=Number.isFinite(plotScore(scenario,evaluation).score);
      const amount=plotAmounts(scenario,evaluation,metric,plan.metered?null:plan.price);
      return 2*Number(score)+Number(!!amount&&amount.every(Number.isFinite));
    },false,chartEffort,candidates);
    const item=row?budgetScenario(row,chartEffort):null;
    const {score,source,context}=item?plotScore(item,evaluation):{};
    const amounts=metric==='fee'&&!plan.metered&&Number.isFinite(plan.price)?[plan.price,plan.price]
      :item?plotAmounts(item,evaluation,metric,plan.metered?null:plan.price):null;
    const hasScore=Number.isFinite(score), hasValue=amounts?.length===2&&amounts.every(Number.isFinite);
    const scoreText=hasScore?score.toFixed(1)+suffix:'';
    const valueEffort=showsAllowance&&hasValue?allowanceEffortLabel(row):'';
    const amountText=hasValue?budgetRange(amounts,axis.format)+' '+axis.label.replace(/^Estimated/,'estimated').replace(/^Monthly/,'monthly'):'';
    const valueSource=metric==='attemptCost'?source
      :metric==='fee'?plan.src:row?.source;
    if(hasScore&&hasValue) {
      const [low,high]=amounts;
      scorePoints.push({plan,low,high,score,source,context,model:item.model,effort:item.effort,turnCost:t3TurnCost(item.benchmark,item.effort),valueSource,scoreText,amountText,valueEffort,tierNote:row.listing||(['fee','attemptCost'].includes(metric)?null:row.tierNote||(row.fixedAllowance&&row.category==='modeled'?row.basis:null))});
    } else {
      const workload=[item?.model,chartEffort,context].filter(Boolean).join(' · ');
      const scoreFact=hasScore?link(source,scoreText):'No '+esc(definition.name)+' score';
      const valueFact=hasValue?link(valueSource,amountText+(valueEffort?' · '+valueEffort:'')):['tasks','perDollar'].includes(metric)&&row?.low>0&&!allowanceMatches(row,chartEffort)
        ?link(row.source,allowanceGap(row,chartEffort)):esc(axis.label)+' unavailable';
      incomplete.push({plan,workload,score,amounts,scoreFact,valueFact});
    }
  }
  const scored=incomplete.filter(p=>Number.isFinite(p.score));
  const details=incomplete.map(p=>'<li><strong>'+esc(p.plan.name)+'</strong> · '+p.scoreFact
    +'<small>'+esc(p.workload)+' · '+p.valueFact+'</small></li>').join('');
  const missing=incomplete.length?'<div class="score-gaps">'
    +(scorePoints.length?'<p>Missing a coordinate</p>':'')+'<ul>'+details+'</ul>'
    +(metric!=='fee'&&scored.some(p=>!p.plan.metered&&Number.isFinite(p.plan.price))
      ?'<button type="button" class="text-button" data-compare-fees>Compare scores by monthly fee</button>':'')+'</div>':'';
  if (!scorePoints.length) {
    if(!plans.length) {
      scoreFigure.innerHTML='<p class="score-empty">Choose plans to plot their scores and value.</p>';
      return;
    }
    $('scoreFigureTitle').textContent=definition.name+' by plan';
    let bestCount=0, bestEffort='';
    if(metric!=='fee') {
      const rows=plans.map(candidatesFor);
      for(const effort of chartEfforts.filter(e=>e!==chartEffort)) {
        const count=rows.filter(group=>group.some(r=>{
          const item=budgetScenario(r,effort);
          return Number.isFinite(plotScore(item,evaluation).score)&&plotAmounts(item,evaluation,metric,r.price)?.every(Number.isFinite);
        })).length;
        if(count>bestCount) { bestCount=count; bestEffort=effort; }
      }
    }
    const shortcut=bestCount?'<button type="button" class="text-button" data-compare-effort="'+esc(bestEffort)+'">Plot '+bestCount+' of '+plans.length+' at '+esc(bestEffort)+'</button>':'';
    const yMax=evaluation==='intelligence'?usageAxisMaximum(Math.max(1,...scored.map(p=>p.score))):100;
    const ticks=[0,20,40,60,80,100].map(i=>'<span class="score-y-tick" style="bottom:'+i+'%">'
      +plotNumber.format(yMax*i/100)+(evaluation==='intelligence'?'':'%')+'</span>').join('');
    // Use categorical positions when the selected value has no measured coordinates.
    // A missing task estimate must never place a plan at numeric zero.
    const points=incomplete.map((p,i)=>{
      const x=(i+.5)/incomplete.length*100;
      const mark=Number.isFinite(p.score)?'<div class="score-dot" style="left:'+x+'%;bottom:'+100*p.score/yMax+'%;--point-color:'+planInk(p.plan.name)+'">'
        +'<span class="score-pin"></span><span class="score-only-value">'+p.scoreFact+'</span></div>':'';
      return mark+'<span class="score-category" style="left:'+x+'%;width:'+100/incomplete.length+'%">'+esc(p.plan.name)+'</span>';
    }).join('');
    const caption=scored.length?titleValue+(incomplete.some(p=>p.amounts)?' and scores have no matched pairs at ':' unavailable at ')+chartEffort+' effort. Horizontal positions identify plans.':
      'No '+definition.name+' scores at '+chartEffort+' for these plans.';
    scoreFigure.innerHTML='<p class="score-note">'+esc(caption)+'</p><div class="score-y-title">'+link(definition.source,definition.axis+' · '+chartEffort)
      +'</div><div class="score-area score-categorical">'+ticks+points+'</div>'+shortcut+missing;
    return;
  }
  const highest=Math.max(...scorePoints.map(p=>p.high));
  const xMax=highest>0?usageAxisMaximum(highest):1;
  const yMax=Math.max(10,Math.ceil(Math.max(...scorePoints.map(p=>p.score))/10)*10);
  const ticks=usageTickPositions.map(i=>'<span class="score-x-tick" style="left:'+i+'%">'
    +esc(['value','fee'].includes(metric)?usageAxisLabel(xMax*i/100,'money'):axis.format(xMax*i/100))+'</span>').join('');
  const yTicks=[0,20,40,60,80,100].map(i=>'<span class="score-y-tick" style="bottom:'+i+'%">'
    +Number((yMax*i/100).toFixed(1))+(evaluation==='intelligence'?'':'%')+'</span>').join('');
  const marks=scorePoints.map(({plan,score,scoreText,amountText,valueEffort,low,high})=>{
    const x=(low+high)/2/xMax*100, y=score/yMax*100;
    const whisker=high>low ? '<span class="score-range" style="left:'+low/xMax*100+'%;bottom:'+y+'%;width:'+(high-low)/xMax*100+'%"></span>':'';
    return '<div style="--point-color:'+planInk(plan.name)+'">'+whisker+'<div class="score-dot" style="left:'+x+'%;bottom:'+y+'%">'
      +'<span class="score-pin" data-score-plan="'+esc(plan.name)+'" aria-hidden="true"></span><button type="button" class="score-label" data-score-plan="'+esc(plan.name)+'" aria-label="'+esc(plan.name+', '+scoreText+' at '+chartEffort+', '+amountText+(valueEffort?', value estimate: '+valueEffort:''))+'">'+esc(plan.name)+(valueEffort?'<small class="point-effort">Value · '+esc(valueEffort)+'</small>':'')+'</button></div></div>';
  }).join('');
  scoreFigure.innerHTML='<div class="score-y-title">'+link(definition.source,definition.axis+' · '+chartEffort)+'</div><div class="score-area">'+yTicks+ticks+marks+'</div>'
    +'<div class="score-x-title">'+esc(axis.label)+'</div><p id="scoreReadout" aria-live="polite"></p>'
    +(evaluation==='terminal'?'<p class="score-note">'+(scorePoints.every(p=>p.context==='mini-swe-agent')
      ?'All plotted models ran in '+link('https://artificialanalysis.ai/evaluations/terminalbench-4-1','mini-swe-agent')+' at the displayed reasoning effort.'
      :new Set(scorePoints.map(p=>p.context)).size>1?'These runs used different agents. Select a plan to see its agent and source.':'Agent: '+esc(scorePoints[0].context))+ '</p>':'')
    +(scorePoints.some(p=>p.low!==p.high)?'<p class="score-note">Horizontal lines span the estimated range. Dots mark its midpoint.</p>':'')
    +(showsAllowance?'<p class="score-note">Point labels show the effort behind each allowance estimate. Scores use the selected benchmark effort.</p>':'')
    +(metric==='attemptCost'?'<p class="score-note">Farther left means lower API cost. Higher means a better benchmark score.</p>':'')
    +(['tasks','perDollar'].includes(metric)?'<p class="score-note">'+({
      frontier:'Full-credit equivalents weight estimated attempts by the model’s mean rubric score.',
      ramp:'Estimated resolutions use Ramp’s pass rate and cost per attempt in the listed native agent.',
      deepswe:'Estimated resolutions use DeepSWE’s pass@1 and mean API cost across scored attempts.',
      terminal:'Estimated resolutions use the measured pass rate and average inference cost per attempt.',
      intelligence:'Estimated attempts use the weighted average cost per Intelligence Index task.',
    })[evaluation]+'</p>':'')+missing;
  selectScorePoint(scorePoints.some(p=>p.plan.name===scoreSelection)?scoreSelection:scorePoints[0].plan.name);
  positionScoreLabels();
}

function renderChart(names = comparedPlans) {
  const stage = stages[usageMetric];
  const usePercent = Math.round(share * 100) + '%';
  const benchmarkWithoutResets = stage.source && stage.id!=='coding' && !usageIncludesResets;
  $('chartHeading').textContent = stage.id === 'base' ? 'Estimated monthly API value' : stage.name;
  $('chartDesc').textContent = stage.desc;
  $('formula').textContent = benchmarkWithoutResets
    ? stage.calc.replace('API value with resets', 'Base API value') : stage.calc;
  $('scale').textContent = stage.unit;
  $('openScenario').textContent = usePercent + ' used';
  $('shareValue').textContent = usePercent;
  $('metricSelect').value = String(usageMetric);
  $('openScenario').hidden = ['price','coding'].includes(stage.id);
  const foot = [
    stage.source && link(stage.id==='coding'?data.sources.frontierBenchmark:data.sources[stage.source], usageEvidenceLabels[stage.source]),
    (stage.id === 'reset' || (stage.source && stage.id!=='coding' && usageIncludesResets)) && link(data.sources.resetGoogle, 'Reset history'),
    '<a href="#sources">Sources and assumptions</a>',
  ];
  $('chartFoot').innerHTML = withLinks(...foot);

  const plans=distinct(names).map(name=>planByName.get(name)).filter(Boolean);
  const includeResets=stage.id==='reset'||(stage.source&&stage.id!=='coding'&&usageIncludesResets);
  const efforts=stage.source?[chartEffort,...chartEfforts.filter(level=>level!==chartEffort)]:[chartEffort];
  const coverage=new Map(efforts.map(level=>[level,0]));
  const scenarios=plans.map(plan=>{
    const candidates=comparisonCandidates(plan,includeResets);
    return new Map(efforts.map(effort=>{
      const benchmarkFor=row=>budgetBenchmarks.get(frontierKey(row.workloadModel,effort));
      const row=comparisonRow(plan,candidate=>{
        const benchmark=benchmarkFor(candidate);
        const [value]=usageChartValues(plan,candidate,stage.id,benchmark,effort);
        if(Number.isFinite(value)) return candidate.low===0 && ['base','reset'].includes(stage.id)?1:3;
        return stage.source&&benchmark && (benchmark.fcTask>0||Number.isFinite(benchmark.pass))?1:0;
      },includeResets,effort,candidates);
      const coding=row?benchmarkFor(row):null;
      const [low,high,reset]=usageChartValues(plan,row,stage.id,coding,effort);
      const available=Number.isFinite(low)&&Number.isFinite(high);
      if(available) coverage.set(effort,coverage.get(effort)+1);
      return [effort,{plan,row,coding,effort,low,high,reset,available}];
    }));
  });
  const ranked=efforts.sort((a,b)=>coverage.get(b)-coverage.get(a));
  const best=ranked[0];
  const anyAvailable=coverage.get(best)>0;
  const coveredPlans=scenarios.filter(group=>ranked.some(level=>group.get(level).available)).length;
  const shared=anyAvailable&&coverage.get(best)===coveredPlans;
  const picker=$('usageEffort');
  if(stage.source && !coverage.get(requestedUsageEffort)) requestedUsageEffort='auto';
  for(const option of picker.options) {
    if(option.value==='auto') {
      option.hidden=!stage.source;
      option.text=anyAvailable?'Auto · '+(shared?best:'per plan'):'Auto';
    } else {
      const count=coverage.get(option.value)||0;
      option.disabled=Boolean(stage.source)&&count===0;
      option.text=stage.source?option.value+' ('+count+'/'+plans.length+')':option.value;
    }
  }
  picker.value=stage.source?requestedUsageEffort:chartEffort;
  const entries=scenarios.map(group=>{
    const level=picker.value==='auto'?(ranked.find(e=>group.get(e).available)||best):picker.value;
    const {plan,row,coding,low,high,reset,available}=group.get(level);
    const [basis, source, sourceLabel] = usageChartEvidence(plan, row, stage.id, available, coding, level);
    const projection=stage.fmt==='count'&&available;
    const value = projection?'≈ '+budgetRange([low,high],estimateCount.format):plan.metered && stage.id === 'price' ? 'Pay as you go'
      : !available && stage.id==='base' && row?.display ? row.display+' / mo' : shownRange(low, high, stage.fmt);
    return {plan, row, coding, level, low, high, reset, available, basis, source, sourceLabel, value};
  });
  $('chartInputs').innerHTML=stage.source&&stage.id!=='coding'?entries.filter(e=>e.available&&e.row).map(({plan,row})=>
    '<p><b>'+esc(plan.name)+'</b> · '+esc(row.method)+' '+link(row.source,'Allowance source')+'</p>').join(''):'';
  renderScoreFigure(entries.map(entry=>entry.plan),new Map(entries.map(e=>[e.plan.name,e.row?.workloadModel])));
  if (!entries.length) {
    $('chart').innerHTML = '<p class="empty">Choose plans to see them here.</p>';
    $('chartAnnounce').textContent = 'No plans selected.';
    return;
  }

  const maximumValue = Math.max(0, ...entries.map(entry => entry.available ? entry.high : 0));
  const maximum = maximumValue > 0 ? (stage.id==='coding'?100:usageAxisMaximum(maximumValue)) : 0;
  const axis = maximum ? '<div class="chart-scale" aria-hidden="true"><span class="chart-scale-label">'
    + esc(stage.short) + '</span><div class="chart-ticks">' + usageTickPositions.map(point =>
      '<span class="chart-tick" style="--tick:' + point + '%">'
      + esc(usageAxisLabel(maximum * point / 100, stage.fmt)) + '</span>').join('') + '</div></div>' : '';
  const lines = entries.map(({plan, row, coding, level, low, high, reset, available, basis, source, sourceLabel, value}) => {
    const modelName = coding?.model || row?.workloadModel || row?.model;
    const model = stage.id === 'price' ? '' : [planPrice(plan), modelName].filter(Boolean).join(' · ');
    const evaluation=$('plotBenchmark').value;
    const sample=row?budgetScenario(row,level):null;
    const benchmarkScore=sample?plotScore(sample,evaluation):null;
    const scoreLabel={ramp:'Ramp',deepswe:'DeepSWE',frontier:'FrontierCode',terminal:'Terminal-Bench',intelligence:'AA Index'}[evaluation];
    const score=(!stage.source||stage.id==='coding')&&Number.isFinite(benchmarkScore?.score)&&(stage.id!=='coding'||evaluation!=='frontier')
      ? link(benchmarkScore.source,benchmarkScore.score.toFixed(1)+(evaluation==='intelligence'?' pts':'%')+' '+scoreLabel,'chart-coding-score')+' · '+esc(sample.effort)
      : '';
    const turnLabel=t3TurnCost(coding,level);
    const turnModel=stage.id==='price' && modelName ? esc(modelName)+' · ' : '';
    const projection=stage.source&&stage.id!=='coding'&&available;
    const resetAllowance=usageIncludesResets?(row?.reset||0):0;
    const allowance=projection?budgetRange([row.low,row.high].map(n=>(n+resetAllowance)*share),formats.money):'';
    const missingQuota=stage.source&&stage.id!=='coding'&&row?.low>0&&!allowanceMatches(row,level);
    const knownCost=missingQuota&&stage.id==='frontier'&&coding?.fcTask>0?link(coding.aaSource||coding.fcSource,measure(coding.fcTask)+' / attempt'):'';
    const tier=projection&&row.id==='sol'?' · 2× Pro 100 estimate':projection&&row.tierNote?' · '+esc(row.tierNote):projection&&row.fixedAllowance&&row.category==='modeled'?' · '+esc(row.basis):'';
    const attemptCost=stage.id==='solved'&&projection?link(coding.aaSource||coding.fcSource,measure(coding.fcTask)+' / attempt'):'';
    const evidence=attemptCost?link(row.source,allowance+' est. API value')+' ÷ '+attemptCost+' × '+link(coding.fcSource,coding.pass.toFixed(1)+'% rubric score')+tier
      :projection?link(row.source,allowance+' est. API value')+(['turns','frontier','aa'].includes(stage.id)?' ÷ ':' · ')+link(source,basis.replace(' · '+level,''))+tier
      :withLinks(knownCost,link(source,basis || sourceLabel) || esc(basis));
    const amount = '<span class="chart-series-value' + (available ? '' : ' is-unavailable') + '">' + esc(missingQuota?'No estimate':value) + '</span>';
    return '<div class="chart-series" role="listitem"><div class="chart-identity"><div class="chart-plan">'
      + providerMark(plan.name) + '<b class="record-primary">' + planNameLink(plan.name, row?.planSource) + '</b></div>'
      + (model ? '<small class="chart-series-model">' + esc(model+(stage.source?' · '+level+' effort':'')) + '</small>' : '')
      + (score ? '<small class="chart-series-model chart-score-line">' + score + '</small>' : '')
      + '<small class="chart-series-model chart-turn-cost">'+turnModel+turnLabel+'</small></div>'
      + usageChartMark(low, high, reset, maximum, planInk(plan.name))
      + '<div class="chart-result">' + amount + '<small class="chart-series-evidence">'
      + evidence + '</small></div></div>';
  }).join('');
  $('chart').innerHTML = '<div class="chart-grid">' + axis
    + '<div class="chart-rows" role="list" aria-label="' + esc(stage.name) + '">' + lines + '</div></div>';

  const keys = [];
  if(stage.source&&picker.value==='auto'&&anyAvailable&&!shared)
    keys.push('Effort varies by plan. Each row shows the setting used for its estimate.');
  if(stage.source&&!anyAvailable&&plans.length)
    keys.push('No selected plan has the data needed for this metric at any effort.');
  if (entries.some(entry => entry.available && entry.high > entry.low)) keys.push('Hatching marks estimated ranges.');
  if (entries.some(entry => entry.reset > 0)) keys.push('Tinted tips show observed reset usage.');
  if (keys.length) $('chartDesc').textContent += ' ' + keys.join(' ');
  $('chartAnnounce').textContent = stage.name + '. ' + entries.map(entry =>
    entry.plan.name + ': ' + (entry.plan.metered && stage.id === 'price' ? 'pay as you go' : entry.available || entry.value!=='—' ? withLinks(entry.value,entry.available?'':entry.basis) : entry.basis)).join('. ');
}

function syncChartWithPlans(names) {
  const dockCount = $('dockCount');
  if (dockCount) dockCount.textContent = names.length ? String(names.length) : '';
  renderChart(names);
}

$('metricSelect').innerHTML = stages.map((stage, index) =>
  '<option value="' + index + '">' + esc(stage.name) + '</option>').join('');
$('metricSelect').addEventListener('change', event => {
  usageMetric = Number(event.target.value);
  renderChart();
});
$('openScenario').addEventListener('click', () => $('scenarioDialog').showModal());
$('useShare').addEventListener('input', event => {
  share = Number(event.target.value) / 100;
  renderChart();
  renderCapacity();
  renderBudgetExplorer();
});
$('useTaskResets').addEventListener('change', event => {
  usageIncludesResets = event.target.checked;
  renderChart();
});
