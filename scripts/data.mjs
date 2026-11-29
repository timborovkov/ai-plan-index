import { readFile } from 'node:fs/promises';

const files = {
  index: 'index', catalog: 'plans', planInclusions: 'plan-features', allowances: 'allowances',
  models: 'model-rates', credits: 'credits', agents: 'cloud-agents', sources: 'sources',
  methodology: 'methodology', benchmarkCosts: 'benchmarks/coding',
  leaderboard: 'benchmarks/terminal-leaderboard', aaTerminalRuns: 'benchmarks/terminal-model-cards',
  additionalRuns: 'benchmarks/terminal-additional', ramp: 'benchmarks/ramp', deepswe: 'benchmarks/deepswe',
};

function requireData(condition, message) {
  if (!condition) throw new Error(message);
}

function unique(records, key, filename) {
  const keys = new Set();
  for (const row of records) {
    const value = key(row);
    requireData(typeof value === 'string' && value.length && !keys.has(value),
      filename + ': missing or duplicate key ' + value);
    keys.add(value);
  }
}

function source(url, record) {
  requireData(URL.canParse(url) && new URL(url).protocol === 'https:', record + ': invalid source ' + url);
}

function number(value, record) {
  requireData(Number.isFinite(value) && value >= 0, record + ': invalid number ' + value);
}

export async function loadIndex() {
  const entries = await Promise.all(Object.entries(files).map(async ([key, name]) => {
    const url = new URL('../data/' + name + '.json', import.meta.url);
    try { return [key, JSON.parse(await readFile(url, 'utf8'))]; }
    catch (error) { throw new Error(name + '.json: ' + error.message); }
  }));
  const { index, catalog, planInclusions, allowances, models, credits, agents, sources, methodology,
    benchmarkCosts, leaderboard, aaTerminalRuns, additionalRuns, ramp, deepswe } = Object.fromEntries(entries);
  requireData(/^\d{4}-\d{2}-\d{2}$/.test(index.updated)
    && new Date(index.updated).toISOString().slice(0, 10) === index.updated, 'Invalid snapshot date');
  unique(catalog, r => r.name, 'plans');
  unique(allowances, r => r.id, 'allowances');
  unique(models, r => r.id, 'model-rates');
  const modelEffort = r => r.model.toLowerCase().replace(/^claude /, '').replace(/[^a-z0-9]/g, '') + '/' + r.effort.toLowerCase();
  unique(benchmarkCosts, modelEffort, 'benchmarks/coding');
  unique(aaTerminalRuns, modelEffort, 'benchmarks/terminal-model-cards');
  for (const [name, rows] of Object.entries({ramp, deepswe})) {
    unique(rows, modelEffort, name);
    for (const row of rows) {
      requireData(row.harness && row.effort && Number.isInteger(row.attempts) && row.attempts > 0 &&
        Number.isInteger(row.passed) && row.passed >= 0 && row.passed <= row.attempts,
        name + ': invalid trial counts for ' + row.model);
      number(row.costPerAttempt, name + '/' + row.model);
    }
  }
  const plans = new Map(catalog.map(plan => [plan.name, plan]));
  const planFor = name => {
    const plan = plans.get(name) || plans.get(index.planAliases[name]);
    requireData(plan, 'Unknown plan ' + name);
    return plan;
  };
  for (const names of Object.values(index.comparisons)) for (const name of names) planFor(name);
  for (const plan of catalog) {
    source(plan.src, plan.name);
    if (plan.price !== null) number(plan.price, plan.name);
  }
  for (const [name, sections] of Object.entries(planInclusions)) {
    planFor(name);
    for (const section of Object.values(sections)) {
      requireData(section.sources?.length, name + ': missing feature evidence');
      for (const [, url] of section.sources) source(url, name);
    }
  }
  for (const row of models) {
    source(row.rateSource, row.id);
    for (const field of ['input','cache','output']) if (row[field] != null) number(row[field], row.id);
  }
  for (const row of benchmarkCosts) {
    for (const [field, citation] of [['fcTask','fcSource'],['pass','fcSource'],['aaTask','aaSource'],['aaScore','aaSource'],['turnCost','turnSource']]) {
      if (row[field] == null) continue;
      number(row[field], row.model + '/' + field);
      source(row[citation], row.model + '/' + field);
    }
  }
  const capacity = allowances.map(row => {
    const plan = planFor(row.plan);
    source(row.source, row.id);
    if (row.low !== null || row.high !== null) {
      number(row.low, row.id); number(row.high, row.id);
      requireData(row.high >= row.low, row.id + ': inverted allowance range');
    }
    return { price: plan.price, cloud: plan.cloud, planSource: plan.src, ...row };
  });
  for (const preset of Object.values(index.presets)) {
    for (const id of preset) requireData(capacity.some(row => row.id === id), 'Unknown preset allowance ' + id);
  }
  for (const url of Object.values(sources)) source(url, 'sources');
  for (const note of methodology) for (const ref of note.links) source(ref.url || sources[ref.source], note.title);
  const benchRows = additionalRuns.map(r => {
    source(r.source, r.model); number(r.score, r.model);
    return [r.model, r.harness, r.score, r.source];
  });
  const terminalTrials = leaderboard.map(r => {
    number(r.solved, r.model); number(r.cost, r.model);
    requireData(Number.isInteger(r.trials) && r.trials > 0 && Number.isInteger(r.solved) && r.solved <= r.trials, 'Invalid trial counts for ' + r.model);
    if (r.displayModel) benchRows.push([r.displayModel, r.displayHarness, Number((100*r.solved/r.trials).toFixed(1)), sources.terminalSource]);
    return [r.model, r.effort, r.harness, r.solved, r.trials, r.cost];
  });
  for (const run of aaTerminalRuns) {
    source(run.source, run.model);
    number(run.fraction, run.model);
    requireData(run.fraction <= 1, 'Invalid success fraction for ' + run.model);
    if (run.costPerTrial != null) number(run.costPerTrial, run.model);
    benchRows.push([run.model + ' · ' + run.effort, run.harness, run.fraction*100, run.source]);
  }
  const cloud = agents.map(r => {
    source(r.terms, r.title); source(r.docs, r.title);
    return [r.title, r.plans, r.host, r.workflow, r.billing, r.terms, r.docs];
  });
  return { updated: index.updated, comparisons: index.comparisons, capacity, catalog, planInclusions, models, openRouterSlugs: index.openRouterSlugs,
    credits: credits.map(row => {
      source(row.source, row.plan);
      return { ...row, price: planFor(row.plan).price };
    }), cloud, sources, methodology, benchRows: benchRows.sort((a,b) => b[2]-a[2]),
    benchmarkCosts, terminalTrials, aaTerminalRuns, ramp, deepswe, presets: index.presets };
}

if (import.meta.main) {
  await loadIndex();
  console.log('Data validated.');
}
