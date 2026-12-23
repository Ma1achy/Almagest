// Draws the scene's remnants, wind bubbles or planetary nebulae with the renderer's own shaders in software WebGPU.
//   node tools/variety/gallery.mjs OUT/ PX '{"class":"remnants","from":0,"count":100,"n":256}' [room, 1.25] [rays a pixel, 1] [march]
// Writes OUT/<i>.f32 (px x px x 8 floats: [O III], H-alpha, [N II], [S II] with [O I] in erg/s/pc^2, starlight in Lsun r/pc^2; reads,
// places and lit pieces a ray) and <i>.json. Several of these may run side by side.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, size, wants, room = '1.25', rays = '1', march = 'plain'] = process.argv;
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(here, '../..');
const scene = execFileSync('npx', ['vite-node', 'tools/variety/scene.ts', wants], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 30 });
const server = http.createServer((q, s) => { const [type, body] = { '/scene': ['application/json', scene], '/lab.js': ['text/javascript', fs.readFileSync(path.join(here, 'lab.js'))] }[q.url] ?? ['text/html', '<html></html>']; s.setHeader('content-type', type); s.end(body); }).listen(0);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--no-sandbox'] });
const page = await browser.newPage(); page.setDefaultTimeout(900000);
page.on('console', m => console.log(m.text())); page.on('pageerror', e => console.log(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.evaluate(async () => {
  const { lab } = await import('/lab.js'), sc = await (await fetch('/scene')).json(), L = await lab(sc), PC = sc.pcPerUnit, scale = [...sc.units.map(x => x / PC ** 2), 1, 1, 1];
  window.draw = async (k, px, room, rays, march) => {
    const o = sc.objects[k], t0 = performance.now(), ax = L.axes(o.view, o.roll), D = sc.far * o.reachPc / PC, states = await L.load(o);
    // half: half width of the picture in local units at the object, (x, y): its middle.
    const shot = async (n, half, x, y, rays) => {
      const to = L.target(n, n);
      for (let r = 0; r < rays; r++) L.device.queue.submit([L.shoot({ eye: o.centre.map((c, i) => c - D * o.view[i] + x * ax.right[i] + y * ax.down[i]), ...ax, focal: 0.5 * n * D / half, w: n, h: n, far: 2.5 * D, frame: r, jitter: rays > 1 ? [(r * 0.7548777 + 0.5) % 1 - 0.5, (r * 0.5698403 + 0.5) % 1 - 0.5] : [0, 0], to, march, globules: o.globules && { first: o.globules.first, rows: Float32Array.from(o.globules.rows) } }).finish()]);
      const a = new Float32Array(await L.read(to, 32 * n * n)); to.destroy(); for (let i = 0; i < a.length; i++) a[i] *= scale[i % 8] / rays; return a;
    };
    // First a coarse look: the frame holds 98.5 % of the light.
    const n1 = 160, half1 = 1.05 * o.reachPc / PC, a1 = await shot(n1, half1, 0, 0, 1), xs = new Float64Array(n1), ys = new Float64Array(n1), p1 = 2 * half1 / n1; let all = 0;
    for (let i = 0; i < n1 * n1; i++) { const v = a1[8 * i] + a1[8 * i + 1] + a1[8 * i + 2] + a1[8 * i + 3]; xs[i % n1] += v; ys[Math.floor(i / n1)] += v; all += v; }
    const ends = h => { let a = 0, s = 0, b = n1 - 1, t = 0; while (s + h[a] < 0.0075 * all) s += h[a++]; while (t + h[b] < 0.0075 * all) t += h[b--]; return [(a - n1 / 2) * p1, (b + 1 - n1 / 2) * p1]; };
    const [xa, xb] = ends(xs), [ya, yb] = ends(ys), half = 0.5 * room * Math.max(xb - xa, yb - ya), a = await shot(px, half, (xa + xb) / 2, (ya + yb) / 2, rays);
    // Light drawn over the law's, in the coarse look (neighbours add to it).
    const law = o.facts.shells ? o.facts.shells.reduce((s, x) => [s[0] + x.o3 * (1 + 1 / 2.98), s[1] + x.ha, s[2] + x.n2, s[3] + x.s2], [0, 0, 0, 0]) : [o.facts.o3 * (1 + 1 / 2.98), o.facts.ha, o.facts.n2 * (1 + 1 / 2.96), 0], drawn = law.map((w, c) => { let s = 0; for (let i = c; i < a1.length; i += 8) s += a1[i]; return w ? +(s * (p1 * PC) ** 2 / w).toFixed(4) : 0; });
    const reads = [], hit = [5, 6, 7].map(c => { let s = 0, m = 0; for (let i = 0; i < px * px; i++) if (a[8 * i + 5] > 0) { s += a[8 * i + c]; m++; if (c === 5) reads.push(a[8 * i + 5]); } return +(s / Math.max(m, 1)).toFixed(1); });
    reads.sort((x, y) => x - y);
    let str = ''; const b = new Uint8Array(a.buffer); for (let i = 0; i < b.length; i += 32768) str += String.fromCharCode(...b.subarray(i, i + 32768));
    return { data: btoa(str), index: o.index, facts: { ...o.facts, view: o.view, roll: o.roll, pcPerPixel: 2 * half * PC / px, drawn, reads: { mean: hit[0], p95: reads[Math.floor(0.95 * reads.length)], places: hit[1], lit: hit[2] }, states, ms: Math.round(performance.now() - t0) } };
  };
  window.count = sc.objects.length;
});
for (let k = 0, m = await page.evaluate(() => window.count); k < m; k++) {
  const b = await page.evaluate(a => window.draw(...a), [k, +size, +room, +rays, march]);
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, `${b.index}.f32`), Buffer.from(b.data, 'base64')); fs.writeFileSync(path.join(out, `${b.index}.json`), JSON.stringify(b.facts));
  console.log(`${b.index} ${b.facts.id} R ${b.facts.radiusPc.toFixed(2)} pc, light ${JSON.stringify(b.facts.drawn)}, ${JSON.stringify(b.facts.reads)}, ${b.facts.ms} ms`);
}
await browser.close(); server.close();
