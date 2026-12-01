import { readFile, writeFile, mkdir, copyFile, rename } from 'node:fs/promises';
import { Script } from 'node:vm';
import { createHash } from 'node:crypto';
import routes from '../src/routes.json' with {type:'json'};
import { renderPlaceholders } from './loading.mjs';
import { discoveryPages, readingView, schema, writeDiscovery } from './discovery.mjs';
import { loadIndex } from './data.mjs';

const root = new URL('../', import.meta.url);
const src = new URL('src/', root);
const dist = new URL('dist/', root);
const read = name => readFile(new URL(name, src), 'utf8');
const modules = {
  __ATLAS_TABLE_HELPERS__: 'mobile-tables.js', __ATLAS_COMPARATOR__: 'plan-compare.js',
  __ATLAS_NAVIGATION__: 'navigation.js', __ATLAS_CHART__: 'chart.js', __ATLAS_BUDGET__: 'budget.js',
  __ATLAS_URL_STATE__: 'url-state.js', __ATLAS_MARKS__: 'provider-marks.json',
};
const [data, template, styles, appTemplate, loadingScript, parts] = await Promise.all([
  loadIndex(), read('index.html'), read('styles.css'), read('app.js'), read('loading.js'),
  Promise.all(Object.entries(modules).map(async ([marker, name]) => [marker, await read(name)])),
]);
const app = parts.reduce((text, [marker, body]) => text.replace(marker, () => body), appTemplate);
const json = JSON.stringify(data);
const digest = createHash('sha256').update(json).digest('hex').slice(0, 12);
const offlineApp = app.replace('__LOAD_DATA__', "JSON.parse(document.getElementById('atlasData').textContent)");
new Script(offlineApp, {filename:'app.js'});
const webApp = app.replace('__LOAD_DATA__', `await fetch(new URL('./data.json?v=${digest}', import.meta.url)).then(response => {
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
})`);
const displayDate = new Intl.DateTimeFormat('en-GB', {
  day:'numeric', month:'short', year:'numeric', timeZone:'UTC',
}).format(new Date(data.updated));
function page(styleEntry, appEntry, web=false) {
  return renderPlaceholders(template,web).replaceAll('__SNAPSHOT_ISO__', data.updated).replaceAll('__SNAPSHOT_DISPLAY__', displayDate)
    .replace('__STYLE_ENTRY__', () => styleEntry).replace('__APP_ENTRY__', () => appEntry);
}
await Promise.all([mkdir(new URL('fonts/', dist), {recursive:true}), mkdir(new URL('outputs/',root), {recursive:true})]);
let offlineStyles = styles;
for (const name of ['ui']) {
  const path = 'fonts/' + name + '.woff2';
  const [font, license] = await Promise.all([readFile(new URL(path, src)), read('fonts/'+name+'-OFL.txt')]);
  offlineStyles = '/*\n'+license+'\n*/\n'+offlineStyles.replace('./'+path,'data:font/woff2;base64,'+font.toString('base64'));
  await Promise.all([writeFile(new URL(path, dist), font), copyFile(new URL('fonts/'+name+'-OFL.txt',src),new URL('fonts/'+name+'-OFL.txt',dist))]);
}
const offlinePage = page('<style>\n'+offlineStyles+'\n</style>',
  '<script id="atlasData" type="application/json">'+json.replaceAll('<','\\u003c')+'</script>\n<script>\n'+offlineApp+'\n</script>').replace('__ROOT__','./').replace('__SECTION__','compare').replace('__SOCIAL_META__','');
const offlinePath = new URL('outputs/AI subscription value.html',root);
const tempPath = new URL('outputs/.offline-'+process.pid+'.tmp',root);
await Promise.all([
  writeFile(new URL('app.js',dist), webApp), writeFile(new URL('styles.css',dist), styles),
  writeFile(new URL('data.json',dist), json), writeFile(tempPath,offlinePage),
]);
await rename(tempPath,offlinePath);
await mkdir(new URL('social/',dist),{recursive:true});
const publicRoot = new URL((process.env.SITE_URL || 'https://plans.timb.dev').replace(/\/?$/,'/'));
const readings = discoveryPages(data);
await writeDiscovery(dist, publicRoot, data);
for (const asset of ['analytics.js','favicon.svg','favicon.ico','apple-touch-icon.png']) {
  await copyFile(new URL(asset,src), new URL(asset,dist));
}
const modelViews={overviewPanel:'overview',tokenPanel:'rates',benchmarkPanel:'costs',terminalPanel:'terminal',repositoryPanel:'repository'};
for (const [section,[title,description]] of Object.entries(routes)) {
  await copyFile(new URL('social/'+section+'.png',src),new URL('social/'+section+'.png',dist));
  for (const home of section==='compare'?[false,true]:[false]) {
    const base=home?'./':'../';
    const directory=home?dist:new URL(section+'/',dist);
    await mkdir(directory,{recursive:true});
    const image=new URL('social/'+section+'.png',publicRoot).href;
    const canonical=new URL(section+'/',publicRoot).href;
    const meta='<link rel="canonical" href="'+canonical+'"><meta property="og:url" content="'+canonical+'">'
      +'<link rel="icon" href="'+base+'favicon.ico" sizes="16x16 32x32 48x48 64x64"><link rel="icon" href="'+base+'favicon.svg" type="image/svg+xml" sizes="any"><link rel="apple-touch-icon" href="'+base+'apple-touch-icon.png">'
      +'<link rel="describedby" href="'+base+'llms.txt" type="text/plain"><script defer src="'+base+'analytics.js"></script>'
      +'<meta property="og:image" content="'+image+'"><meta name="twitter:image" content="'+image+'">'
      +'<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/png">'
      +'<meta property="og:image:alt" content="'+title+' — Tim’s AI Plan Index"><meta name="twitter:image:alt" content="'+title+' — Tim’s AI Plan Index">';
    const pane=section==='models'?'rates':section;
    const webPage=page('<link rel="stylesheet" href="'+base+'styles.css">','<script>'+loadingScript+'</script>',true)
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => schema(section,publicRoot,data.updated))
      .replace(/<noscript>[\s\S]*?<\/noscript>/, () => readingView(readings[section],section,base,data.updated))
      .replace('<!--analytics-settings-->', '<button type="button" class="text-button" id="analyticsSettings" hidden>Analytics settings</button>')
      .replace('<!--analytics-panel-->', '<aside hidden id="analyticsPanel" class="analytics-panel" aria-labelledby="analyticsTitle"><strong id="analyticsTitle">Allow usage analytics?</strong><p>Google Analytics measures visits to this index. You can change your choice in the footer.</p><div><button class="text-button" data-analytics-choice="decline">Decline</button> <button class="text-button" data-analytics-choice="allow">Allow</button></div></aside>')
      .replace('<head>', '<head><script>document.documentElement.dataset.load="pending"</script>')
      .replace('__ROOT__',base).replace('__SECTION__',section).replace('__SOCIAL_META__',meta)
      .replace(/<title>.*?<\/title>/,'<title>'+title+' | Tim’s AI Plan Index</title>')
      .replace(/((?:property="og:title"|name="twitter:title") content=")[^"]*/g,'$1'+title+' | Tim’s AI Plan Index')
      .replace(/((?:property="og:description"|name="(?:twitter:)?description") content=")[^"]*/g,'$1'+description)
      .replace(/href="#([\w-]+)"/g,(_,id)=>{
        const target=id==='workloadRankings'?'plans/?view=workloads':modelViews[id]?'models/'+(id==='overviewPanel'?'':'?view='+modelViews[id]):id==='rates'?'models/':id==='usage-chart'?'compare/#usage-chart':id+'/';
        return 'data-route="'+id+'" href="'+base+target+'"';
      })
      .replace(/(<section id="([^"]+)" class="workspace-pane"[^>]*?)>/g,(_,tag,id)=>tag.replace(' hidden','')+(id===pane?'':' hidden')+'>')
      .replace('<section id="guideIntro"',section==='compare'?'<section id="guideIntro"':'<section hidden id="guideIntro"');
    await writeFile(new URL('index.html',directory),webPage);
  }
}
// Static hosts serve this entry point for previously shared Budget links.
await mkdir(new URL('budget/',dist),{recursive:true});
await writeFile(new URL('budget/index.html',dist),`<!doctype html><html lang="en"><meta charset="utf-8"><title>Workload rankings · Plans</title><script>
const target=new URL('../plans/',location.href);
target.search=location.search;
target.searchParams.set('view','workloads');
location.replace(target);
</script><a href="../plans/?view=workloads">Open workload rankings</a></html>`);
console.log('Built dist/ and the offline index for '+data.catalog.length+' plans ('+data.updated+').');
