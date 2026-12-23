// Times the nebulae on a real graphics card: node tools/variety/bench.mjs, then open the address it prints. See BENCH.md.
//   --software   run it here in the software renderer instead (checks that it works; its times mean nothing)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { createRequire } from 'node:module';
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(here, '../..');
console.log('Laying out the scene (about ten seconds)...');
const scene = execFileSync('npx', ['vite-node', 'tools/variety/scene.ts', '{"class":"bench","n":512,"alone":true}'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 30 });
let done; const result = new Promise(r => { done = r; });
const server = http.createServer((q, s) => {
  const at = q.url.split('?')[0];
  if (at === '/done') { let body = ''; q.on('data', x => { body += x; }); q.on('end', () => { s.end(); done(JSON.parse(body)); }); return; }
  const [type, body] = at === '/scene' ? ['application/json', scene] : at === '/lab.js' ? ['text/javascript', fs.readFileSync(path.join(here, 'lab.js'))] : ['text/html', fs.readFileSync(path.join(here, 'bench.html'))];
  s.setHeader('content-type', type); s.end(body);
}).listen(0, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${server.address().port}/`;
  if (!process.argv.includes('--software')) { console.log(`Open ${url} in Chrome or Edge, and leave the tab in front until it says Done.`); return; }
  const { chromium } = createRequire(import.meta.url)('playwright');
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'] });
  const p = await b.newPage(); p.on('console', m => console.log(m.text())); await p.goto(`${url}?frames=1`); await result; await b.close();
});
const r = await result; server.close();
if (r.failed) { console.error(r.failed); process.exit(1); }
console.log(`${r.card || 'unnamed card'}, ${r.clock} clock`); console.table(r.results);
process.exit(0);
