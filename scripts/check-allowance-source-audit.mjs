import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {allowanceActiveOn,applyAllowanceReview} from './allowance-audit.mjs';
import {loadIndex} from './data.mjs';

const read=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const [ledger,audit,archive,projections]=await Promise.all([
  read('allowances'),read('imports/all-allowance-audit-2026-12-06'),
  read('imports/allowance-sample-records-2026-12-06'),read('subscription-estimates')
]);
const rows=new Map(ledger.map(r=>[r.id,r]));
assert.equal(audit.rows.length,rows.size);
assert.deepEqual(audit.rows.map(r=>r.id).sort(),[...rows.keys()].sort(),'every allowance needs an individual audit');
assert.deepEqual(audit.projections.map(r=>r.model).sort(),projections.map(r=>r.model).sort());
const sum=xs=>xs.reduce((a,b)=>a+b,0),dot=(a,b)=>sum(a.map((v,i)=>v*b[i]));
const close=(actual,expected,tolerance,label)=>assert(Math.abs(actual-expected)<=tolerance,`${label}: ${actual} vs ${expected}`);
let calculations=0;
for(const entry of audit.rows) {
  const row=rows.get(entry.id),c=entry.calculation;
  assert(entry.finding&&entry.status&&entry.sources.length,entry.id+': missing audit evidence');
  for(const source of entry.sources) assert(new URL(source).protocol==='https:');
  assert.equal(row.low,entry.after.low,entry.id+': audit is stale');
  assert.equal(row.high,entry.after.high,entry.id+': audit is stale');
  if(!c) continue;
  let low,high;
  switch(c.kind) {
    case 'published': low=high=c.value;break;
    case 'scaled': low=high=c.base*c.factor;break;
    case 'scaled-range': [low,high]=c.base.map(n=>n*c.factor);break;
    case 'weighted-quota': low=high=sum(c.apiWorth)/sum(c.weeklyPoints)*100*c.weeksPerMonth;break;
    case 'token-quota': low=high=dot(c.tokens,c.apiRates)/1e6/c.weeklyFraction*c.weeksPerMonth;break;
    case 'credit-pool':
      close(sum(c.mix),1,1e-12,entry.id+' token mix');
      low=c.credits*c.periodsPerMonth*c.tokensPerCreditUnit/1e6*dot(c.mix,c.apiRates)/dot(c.mix,c.debit);
      high=low/c.offPeakFactor;break;
    case 'token-caps': {
      const tokens=Math.min(c.inputCap/(c.mix[0]+c.mix[1]),c.outputCap/c.mix[2])/c.debitFactor;
      [low,high]=c.priceFactors.map(f=>tokens/1e6*dot(c.mix,c.apiRates)*f);break;
    }
    default:assert.fail('Unknown calculation '+c.kind);
  }
  // Preserve the precision in pre-existing source values; corrected calculations retain full precision.
  const tolerance=c.tolerance??(entry.changedFields.includes('low')?1e-8:c.kind==='published'?0:Number.isInteger(row.low)&&Number.isInteger(row.high)?1:.011);
  close(row.low,low,tolerance,entry.id+' low');close(row.high,high,tolerance,entry.id+' high');
  calculations++;
}

// Replay the corrected values from the archived upstream token records, independently
// of the convenient arithmetic constants in our audit manifest.
const source=name=>archive.sources.find(s=>s.url.endsWith('/'+name)).record;
const local=source('local-samples-round1-2026-11-09.json');
const opus=local.samples.find(s=>s.id==='claude-pro-opus55-5h-2026-11-07');
const t=opus.tokens,p=opus.pricesPerMtok;
assert.equal(t.cacheWriteTtl,'1h');
const worth=(t.cacheRead*p.cacheRead+t.input*p.input+t.output*p.output+t.cacheWrite*t.actual1hWritePerMtok)/1e6;
const parts=opus.percentagePointMerge.existing;
const pro=(worth+sum(parts.map(s=>s.worthUsd)))/(opus.window.weekShare*100+sum(parts.map(s=>s.weeklyPp)))*400;
close(rows.get('p58').low,pro,1e-8,'Claude Pro original components');
assert.equal(rows.get('p58').sampleEffort,null,'pooled quota samples are not Max effort');
const max=source('claude-max5x-opus55-round1-2026-10-03.json').items[0];
const mt=max.observed.session.claudeOpus55;
const maxWorth=(mt.inputTokens*4+mt.outputTokens*20+mt.cacheReadTokens*.2+mt.cacheWriteTokens*8)/1e6;
const maxFraction=parseFloat(max.observed.limits.currentWeekAllModels)/100;
close(rows.get('p74').low,maxWorth/maxFraction*4,1e-8,'Claude Max original components');
// Repricing cannot establish whether the session consumed all of the weekly meter.
assert(rows.get('p74').method.includes('cannot confirm'));
const flash=source('community-issues-round1-2026-09-29.json').entries.find(s=>s.id==='issue54-google-ai-pro-gemini38flash');
const b=source('gemini-weekly-round7-2026-09-21.json').items.find(s=>s.id==='B_segment').observed;
const fp=b.pricesUsed,bt=b.bTotal;
const flashWorth=flash.tokensM.input*fp.input+flash.tokensM.cacheRead*fp.cache+flash.tokensM.output*fp.output;
const localFlashWorth=(bt.uncachedIn*fp.input+bt.cachedIn*fp.cache+bt.out*fp.output)/1e6;
close(flashWorth,204.915,1e-8,'Flash original community token costs');
close(rows.get('p61').low,(flashWorth+localFlashWorth)/(flash.weeklyPctDelta+bt.deltaPct)*400,1e-8,'Flash pooled estimate');
assert.deepEqual(rows.get('p61').sampleEfforts,['Low','Medium']);
assert(rows.get('p59').historicalSnapshot,'unresolved source conflict cannot feed current comparisons');
assert.equal(rows.get('p59').sampleEffort,null);

// Promotion windows are inclusive and mutually exclusive with their replacement.
for(const [regularId,promoId] of [['p50','p51'],['p53','p54'],['p56','p57']]) {
  const regular=rows.get(regularId),promo=rows.get(promoId);
  assert(!allowanceActiveOn(promo,'2026-11-23'));
  for(const day of ['2026-11-24','2026-12-06','2026-12-24']) {
    assert(allowanceActiveOn(promo,day));assert(!allowanceActiveOn(regular,day));
  }
  assert(!allowanceActiveOn(promo,'2026-12-25'));assert(allowanceActiveOn(regular,'2026-12-25'));
  assert(applyAllowanceReview(promo,null,'2026-12-25').inactiveAsOf);
}
const data=await loadIndex();
assert(data.capacity.find(r=>r.id==='p50').inactiveAsOf);
assert(!data.capacity.find(r=>r.id==='p51').inactiveAsOf);
console.log(`Audited all ${rows.size} allowances and ${projections.length} projections; replayed ${calculations} calculations, original sample corrections and promotion boundaries.`);
