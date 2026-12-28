// The web as the page draws it, without the page: makes the blocks and the galaxies in four processes, draws them in the software browser.
//   node tools/studies/early/web-picture.mjs <folder> <width> <height> '{"web":"picture","webRedshift":0}' [samples a side of a cell, 2]      -> <folder>/web.rgba; made blocks stay in <folder>/made
import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
const [, me, out, w, h, obs, sub, part] = process.argv, width = +w, height = +h, dir = resolve(out), made = join(dir, 'made'); mkdirSync(made, { recursive: true });
const raw = { name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' })); } };
const bundle = async (contents, platform) => (await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', platform, plugins: [raw], loader: { '.json': 'json' }, define: { 'import.meta.url': '"file:///x"' }, logLevel: 'error' })).outputFiles[0].text;
const common = `export { webViewOf } from './src/kinds/cosmos/early-universe/web/view'; export { blocksInView } from './src/kinds/cosmos/early-universe/view-blocks';`, code = join(dir, 'node.mjs');
if (part === undefined) writeFileSync(code, await bundle(`${common} export { blockOf, peopleOf } from './src/kinds/cosmos/early-universe/web/map';`, 'node'));
const m = await import(code), view = m.webViewOf(JSON.parse(obs), 1, { eye: [136.5, 224, 123.5], rows: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], tan: 1 });
const list = m.blocksInView(view.eye, view.rows, [view.tan, view.tan * height / width], view.near, view.far), name = c => `${view.redshift(c)}_${c.join('_')}`;
if (part !== undefined) {
  // tiles of 64 Mpc stay together: their making is most of the work
  const mine = list.filter(c => (((Math.floor(c[0] / 4) * 7 + Math.floor(c[1] / 4) * 3 + Math.floor(c[2] / 4)) % 4) + 4) % 4 === +part).sort((a, b) => { const k = c => c.map(v => Math.floor(v / 4) + 50).join(); return k(a) < k(b) ? -1 : 1; });
  for (const c of mine) { const f = join(made, name(c)); if (existsSync(f)) continue; const b = m.blockOf({ seed: 1, z: view.redshift(c), cell: c }); writeFileSync(f, Buffer.concat([Buffer.from(b.span.buffer), Buffer.from(b.moved.buffer), Buffer.from(b.halos.buffer)])); }
  if (+part === 0) writeFileSync(join(dir, 'people'), Buffer.concat(view.people.map(p => Buffer.from(m.peopleOf(p).rows.buffer))));
  process.exit(0);
}
let t = Date.now(); await Promise.all([0, 1, 2, 3].map(i => new Promise((y, n) => fork(me, [out, w, h, obs, sub ?? '2', String(i)]).on('exit', c => c ? n(Error(`part ${i}`)) : y())))); console.log(list.length, 'blocks', (Date.now() - t) / 1000, 's');
const { chromium } = await import('playwright'), { softBrowser } = await import('../../cli/browser/soft-browser.mjs'), page_ = await bundle(`${common} export { EarlyWeb } from './src/kinds/cosmos/early-universe/web/pass.gpu';`, 'browser');
const server = createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p === '/') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html>'); } else if (p === '/code.js') { r.setHeader('content-type', 'text/javascript'); r.end(page_); } else r.end(readFileSync(join(dir, p.slice(1)))); }).listen(0);
await new Promise(y => server.once('listening', y));
const browser = await softBrowser(chromium), page = await browser.newPage(); page.on('console', x => console.log('page:', x.text()));
try {
  t = Date.now(); await page.goto(`http://localhost:${server.address().port}/`);
  const s = await page.evaluate(async ({ width, height, obs, sub }) => {
    const { EarlyWeb, webViewOf } = await import('/code.js'), v = webViewOf(JSON.parse(obs), 1, { eye: [136.5, 224, 123.5], rows: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], tan: 1 }), ad = await navigator.gpu.requestAdapter(), device = await ad.requestDevice();
    device.onuncapturederror = e => console.log(e.error.message.slice(0, 1500));
    v.sub = sub; const web = new EarlyWeb(device), all = new Map(), want = new Map(), get = async f => (await fetch('/' + f)).arrayBuffer();
    const jobs = { ask: (_, n, d) => { const k = n === 'block' ? `made/${d.z}_${d.cell.join('_')}` : 'people'; if (!all.has(k)) want.set(k, n); return k; }, hopeless: () => false, begin() {}, idle: () => !want.size, take: () => [...all].filter(([, x]) => x).map(([key, made]) => { all.set(key, null); return { key, made }; }) };
    for (let i = 0; i < 3; i++) {
      web.update(jobs, v, width, height, want.size === 0 && i > 0);
      for (const k of [...want.keys()]) { const b = await get(k); all.set(k, k === 'people' ? { rows: new Float32Array(b) } : { span: new Float32Array(b, 0, 6), moved: new Int16Array(b, 24, 4 * 39 ** 3), halos: new Float32Array(b, 24 + 8 * 39 ** 3) }); want.delete(k); }
    }
    while (web.pending) { web.update(jobs, v, width, height, true); await device.queue.onSubmittedWorkDone(); }
    const tex = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage: 17 }), e = device.createCommandEncoder(); web.encode(e, tex.createView(), 'rgba8unorm', v, width, height);
    const pitch = Math.ceil(width / 64) * 256, b = device.createBuffer({ size: pitch * height, usage: 9 }); e.copyTextureToBuffer({ texture: tex }, { buffer: b, bytesPerRow: pitch }, [width, height]); device.queue.submit([e.finish()]); await b.mapAsync(1);
    const o = new Uint8Array(b.getMappedRange()); let x = ''; for (let y = 0; y < height; y++) x += String.fromCharCode(...o.subarray(y * pitch, y * pitch + 4 * width)); console.log('held', web.held / 1e6, 'galaxies', web.people?.count, 'missing', web.missing); return btoa(x);
  }, { width, height, obs, sub: +(sub ?? 2) });
  writeFileSync(join(dir, 'web.rgba'), Buffer.from(s, 'base64')); console.log('drawn', (Date.now() - t) / 1000, 's');
} finally { await browser.close(); server.close(); }
