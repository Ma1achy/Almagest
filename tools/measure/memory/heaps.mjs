// node tools/measure/memory/heaps.mjs VIEW… : flies from view to view in the software browser and adds up the objects of the page and of all its workers, which share 4 GB
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { freePort } from '../../cli/browser/free-port.mjs';
import { listeningBrowser } from '../../cli/browser/soft-browser.mjs';
import { softCanvas } from '../../cli/gpu-safe/guard.mjs';
import { settings } from '../../cli/session/driver.mjs';
import { serveBuilt, wantsBuilt } from '../../cli/session/built.mjs';
import { judge, tableOf } from './judge.mjs';

const views = process.argv.slice(2), STAY_S = Number(process.env.STAY ?? 100), EACH_MS = 5000;
if (!views.length) { console.error('Name the views to fly to'); process.exit(2); }
const began = performance.now(), nowS = () => Math.round((performance.now() - began) / 1000), rest = ms => new Promise(done => setTimeout(done, ms));
for (const sign of ['SIGTERM', 'SIGINT', 'SIGALRM']) process.on(sign, () => process.exit(9));
const { browser, debuggerUrl } = await listeningBrowser(chromium, { log: line => { if (/OOM|out of memory/i.test(line)) console.log(`${nowS()} s, the browser: ${line.slice(0, 200)}`); } });
const server = wantsBuilt() ? await serveBuilt() : await createServer({ ...settings, esbuild: { ...settings.esbuild, sourcemap: false }, server: { ...settings.server, port: await freePort(), strictPort: true, ws: true } });
if (server.listen) await server.listen();
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
await softCanvas(page);
let ended = false;
page.on('crash', () => { ended = true; });

const socket = new WebSocket(debuggerUrl), waits = new Map(), threads = new Map();
await new Promise(open => { socket.onopen = open; });
let next = 1;
const send = (method, params = {}, sessionId) => new Promise(done => { const id = next++; waits.set(id, done); socket.send(JSON.stringify({ id, method, params, sessionId })); setTimeout(() => { waits.delete(id); done(undefined); }, EACH_MS); });
const listen = sessionId => send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);
socket.onmessage = ({ data }) => {
  const { id, result, method, params } = JSON.parse(data);
  if (id) { waits.get(id)?.(result); waits.delete(id); return; }
  if (method === 'Target.detachedFromTarget') threads.delete(params.sessionId);
  if (method !== 'Target.attachedToTarget' || !['page', 'worker'].includes(params.targetInfo.type)) return;
  threads.set(params.sessionId, params.targetInfo.type === 'page' ? 'page' : params.targetInfo.url.split('/').pop().split(/[.?-]/)[0]);
  void listen(params.sessionId);
};
await listen();

await page.goto(server.resolvedUrls.local[0] + 'index.html?seed=1&menu=0', { waitUntil: 'domcontentloaded', timeout: 300_000 });
await page.waitForFunction(() => window.almagest?.ready, null, { timeout: 300_000 });
const last = new Map(), rows = [];
async function read(view) {
  for (const [id] of threads) { const heap = await send('Runtime.getHeapUsage', {}, id); if (heap) last.set(id, heap); }
  for (const id of last.keys()) if (!threads.has(id)) last.delete(id);
  const sum = key => [...last.values()].reduce((all, heap) => all + heap[key], 0) / 1e6;
  const row = { view, atS: nowS(), takenMB: sum('totalSize'), usedMB: sum('usedSize'), buffersMB: sum('backingStorageSize'), widest: Math.max(...[...last.values()].map(heap => heap.usedSize)) / 1e6, threads: last.size };
  rows.push(row);
  console.log(tableOf(row));
}
await read('at the start');
for (const view of views) {
  void page.evaluate(name => window.almagest.ask(['go', name, '--arrive']), view).then(() => console.log(`${nowS()} s, arrived at ${view}`), error => console.log(String(error).slice(0, 200)));
  const until = performance.now() + 1000 * STAY_S;
  while (!ended && performance.now() < until) { await read(view); await rest(EACH_MS); }
  if (ended) break;
}
const verdict = judge(rows, { ended });
console.log(verdict.says);
await Promise.race([browser.close(), rest(5000)]);
process.exit(verdict.pass ? 0 : 1);
