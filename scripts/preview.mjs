import { fileURLToPath } from 'node:url';

const dist = new URL('../dist/', import.meta.url);
const buildScript = fileURLToPath(new URL('./build.mjs', import.meta.url));
const dev = process.argv.includes('--dev');
const files = new Set(['index.html','app.js','styles.css','data.json','fonts/ui.woff2','fonts/editorial.woff2',
  'fonts/ui-OFL.txt','fonts/editorial-OFL.txt']);
let building;
const server = Bun.serve({
  hostname:'127.0.0.1', port:Number(process.env.PORT ?? 3000),
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.slice(1) || 'index.html';
    if (!files.has(path)) return new Response('Not found', {status:404});
    if (dev && path === 'index.html') {
      building ??= Bun.$`${process.execPath} ${buildScript}`.quiet().finally(() => { building = undefined; });
      try { await building; }
      catch (error) { return new Response(String(error.stderr || error.message), {status:500}); }
    }
    const file = Bun.file(new URL(path, dist));
    if (!await file.exists()) return new Response('Run bun run build first.', {status:404});
    return new Response(file, {headers:{'Cache-Control':'no-cache'}});
  },
});
console.log(server.url.href);
