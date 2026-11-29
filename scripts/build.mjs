import { readFile, writeFile, mkdir, copyFile, rename } from 'node:fs/promises';
import { Script } from 'node:vm';
import { createHash } from 'node:crypto';
import { loadIndex } from './data.mjs';

const root = new URL('../', import.meta.url);
const src = new URL('src/', root);
const dist = new URL('dist/', root);
const read = name => readFile(new URL(name, src), 'utf8');
const modules = {
  __ATLAS_TABLE_HELPERS__: 'mobile-tables.js', __ATLAS_COMPARATOR__: 'plan-compare.js',
  __ATLAS_NAVIGATION__: 'navigation.js', __ATLAS_CHART__: 'chart.js', __ATLAS_BUDGET__: 'budget.js',
  __ATLAS_MARKS__: 'provider-marks.json',
};
const [data, template, styles, appTemplate, parts] = await Promise.all([
  loadIndex(), read('index.html'), read('styles.css'), read('app.js'),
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
}).catch(error => {
  document.getElementById('chart').textContent='The comparison data could not load. Refresh the page to retry.';
  throw error;
})`);
const displayDate = new Intl.DateTimeFormat('en-GB', {
  day:'numeric', month:'short', year:'numeric', timeZone:'UTC',
}).format(new Date(data.updated));
function page(styleEntry, appEntry) {
  return template.replaceAll('__SNAPSHOT_ISO__', data.updated).replaceAll('__SNAPSHOT_DISPLAY__', displayDate)
    .replace('__STYLE_ENTRY__', () => styleEntry).replace('__APP_ENTRY__', () => appEntry);
}
await Promise.all([mkdir(new URL('fonts/', dist), {recursive:true}), mkdir(new URL('outputs/',root), {recursive:true})]);
let offlineStyles = styles;
for (const name of ['ui', 'editorial']) {
  const path = 'fonts/' + name + '.woff2';
  const [font, license] = await Promise.all([readFile(new URL(path, src)), read('fonts/'+name+'-OFL.txt')]);
  offlineStyles = '/*\n'+license+'\n*/\n'+offlineStyles.replace('./'+path,'data:font/woff2;base64,'+font.toString('base64'));
  await Promise.all([writeFile(new URL(path, dist), font), copyFile(new URL('fonts/'+name+'-OFL.txt',src),new URL('fonts/'+name+'-OFL.txt',dist))]);
}
const offlinePage = page('<style>\n'+offlineStyles+'\n</style>',
  '<script id="atlasData" type="application/json">'+json.replaceAll('<','\\u003c')+'</script>\n<script>\n'+offlineApp+'\n</script>');
const webPage = page('<link rel="stylesheet" href="./styles.css">',
  '<script type="module" src="./app.js"></script>');
const offlinePath = new URL('outputs/AI subscription value.html',root);
const tempPath = new URL('outputs/.offline-'+process.pid+'.tmp',root);
await Promise.all([
  writeFile(new URL('app.js',dist), webApp), writeFile(new URL('styles.css',dist), styles),
  writeFile(new URL('data.json',dist), json), writeFile(tempPath,offlinePage),
]);
await Promise.all([rename(tempPath,offlinePath), writeFile(new URL('index.html',dist),webPage)]);
console.log('Built dist/ and the offline index for '+data.catalog.length+' plans ('+data.updated+').');
