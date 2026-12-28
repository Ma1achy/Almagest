// The timing page: every view at 3024 x 1890, moving slowly, 240 frames, GPU time stamps by pass. Needs the maps of prepare.sh and refs.sh.
import { type ViewSpec, camera, open } from './page';
const el = (id: string) => document.getElementById(id)!, say = (t: string) => { el('s').textContent = t; };
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? NaN, p95 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length * .95)] ?? NaN;
(async () => {
  const views = await (await fetch('/views.json')).json() as Record<string, ViewSpec>, q = new URLSearchParams(location.search), set = q.get('set') ?? 'default', N = +(q.get('frames') ?? 240), W = +(q.get('w') ?? 3024), only = q.get('views')?.split(','), report: unknown[] = [];
  const info = (await navigator.gpu?.requestAdapter())?.info; if (!info) { say('This browser has no WebGPU.'); return; }
  for (const [name, v0] of Object.entries(views)) {
    if (only && !only.includes(name)) continue; say(`${name}: loading maps`); const v = { ...v0, h: Math.round(v0.w * 0.625) }; let s; try { s = await open(name, v, set, {}, W / v.w); } catch (e) { say(`${name}: ${e}`); continue; }
    if (!s.planet) { say(s.errors.join("\n")); continue; }
    const { dev, planet, ts } = s, names: string[] = [], qs = ts ? dev.createQuerySet({ type: 'timestamp', count: 32 }) : null, rb = dev.createBuffer({ size: 256, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), all: Record<string, number[]> = {}, wall: number[] = []; let t0 = 0;
    for (let n = 0; n < N; n++) {
      const { cam, star } = camera({ ...v, head: v.head + n * 0.05 }), e = dev.createCommandEncoder(); names.length = 0; planet.frame(e, cam, star, n, false, true, qs ? p => { const i = names.push(p) - 1; return { querySet: qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 }; } : undefined);
      let mb: GPUBuffer | null = null; if (qs) { e.resolveQuerySet(qs, 0, 2 * names.length, rb, 0); mb = dev.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }); e.copyBufferToBuffer(rb, 0, mb, 0, 256); }
      dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); const t1 = performance.now(); if (n > 16) wall.push(t1 - t0); t0 = t1; if (mb) { await mb.mapAsync(GPUMapMode.READ); const d = new BigUint64Array(mb.getMappedRange()); if (n > 16) names.forEach((p, i) => (all[p] ??= []).push(Number(d[2 * i + 1]! - d[2 * i]!) / 1e6)); mb.destroy(); } if (n % 30 === 0) say(`${name}: frame ${n}`);
    }
    const rows = Object.entries(all).map(([p, a]) => [p, med(a), p95(a)] as const), sum = rows.reduce((a, r) => a + r[1], 0); report.push({ name, set, width: planet.width, height: planet.height, megabytes: Math.round(planet.bytes / 1048576), passes: rows.map(r => ({ pass: r[0], ms: r[1], p95: r[2] })), sum, submitToDone: med(wall), errors: s.errors });
    el('o').insertAdjacentHTML('beforeend', `<h2>${name}</h2><table><tr><th>Pass<th>median ms<th>95 % ms</tr>${rows.map(r => `<tr><td>${r[0]}<td>${r[1].toFixed(2)}<td>${r[2].toFixed(2)}</tr>`).join('')}<tr><th>Sum of passes<th>${ts ? sum.toFixed(2) : 'no time stamps'}<th></tr><tr><td>Submit to done<td>${med(wall).toFixed(2)}<td>${p95(wall).toFixed(2)}</tr></table>`); planet.destroy(); dev.destroy();
  }
  say(`Done on ${info.vendor} ${info.architecture} ${info.description}. ${W} px wide, setting "${set}".`); el('o').insertAdjacentHTML('beforeend', `<pre>${JSON.stringify(report, null, 1)}</pre>`); await fetch('/out/timing.json', { method: 'POST', body: JSON.stringify({ gpu: { vendor: info.vendor, architecture: info.architecture, description: info.description }, report }, null, 1) });
})().catch(e => say(String(e)));
