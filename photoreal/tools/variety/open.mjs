// A bare page in software WebGPU (or on a real card, with CHROMIUM set) that serves lab.js and a scene of scene.ts.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(here, '../..');
export const SOFTWARE = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'];
export const launch = () => chromium.launch({ executablePath: process.env.CHROMIUM ?? (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: SOFTWARE });
export const sceneOf = wants => execFileSync('npx', ['vite-node', 'tools/variety/scene.ts', wants], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 30 });
/** Serves /scene, /lab.js and one page; post: what to do with a body sent to /done. */
export function serve(scene, html = '<html></html>', post = () => {}) {
  const server = http.createServer((q, s) => {
    const at = q.url.split('?')[0];
    if (at === '/done') { let body = ''; q.on('data', x => { body += x; }); q.on('end', () => { s.end(); post(JSON.parse(body)); }); return; }
    const [type, body] = at === '/scene' ? ['application/json', scene] : at === '/lab.js' ? ['text/javascript', fs.readFileSync(path.join(here, 'lab.js'))] : ['text/html', html];
    s.setHeader('content-type', type); s.end(body);
  });
  return new Promise(r => { server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })); });
}
export async function openLab(wants) {
  const site = await serve(sceneOf(wants)), browser = await launch(), page = await browser.newPage(); page.setDefaultTimeout(900000);
  page.on('console', m => console.log(m.text())); page.on('pageerror', e => console.log(String(e)));
  await page.goto(site.url);
  return { page, close: async () => { await browser.close(); site.close(); } };
}
