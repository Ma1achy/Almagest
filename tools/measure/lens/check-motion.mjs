// Falling in, fast flight and the warp bubble on the software adapter against the old programs' numbers (tests/unit/engine/render/light/lens/view/motion.json): node tools/measure/lens/check-motion.mjs
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { runWgsl, wgsl } from './run-wgsl.mjs';
const root = new URL('../../..', import.meta.url).pathname, server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const { Fall, fallRows, fallStart, observerRows, warpTable } = await server.ssrLoadModule('/tools/measure/lens/check-motion.ts'); await server.close();
const old = JSON.parse(readFileSync(root + 'tests/unit/engine/render/light/lens/view/motion.json', 'utf8')), n = old.ways.length, lens = f => wgsl(root + `src/engine/render/light/lens/view/${f}.wgsl`), ways = Float32Array.from(old.ways.flatMap(d => [...d, 0]));
const code = (own, file, call) => `@group(0) @binding(0) var<storage, read> ways: array<vec4f>;\n@group(0) @binding(1) ${own};\n@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;\n${lens(file)}\n@compute @workgroup_size(4) fn main(@builtin(global_invocation_id) i: vec3u) { let d = ways[i.x].xyz; out[i.x] = ${call}; }`;
const job = (code, data, uniform) => ({ code, entry: 'main', groups: [n / 4, 1, 1], out: { binding: 2, bytes: 16 * n }, buffers: [{ binding: 0, data: ways }, { binding: 1, data, uniform }] });
const falls = new Map(), cases = [
  ...old.flight.map(f => ({ name: `speed ${Math.hypot(...f.beta).toFixed(4)}`, seen: f.seen, job: job(code('var<uniform> own: Observer', 'observer', 'vec4f(boost_view(d, own).dir, boost_view(d, own).g)'), Float32Array.from(observerRows(f.beta)), true) })),
  ...old.fall.map(f => { const p = falls.get(f.a) ?? new Fall(fallStart(60, f.th, f.a), f.a, f.end); falls.set(f.a, p); return { name: `spin ${f.a}, r ${f.r}`, seen: f.seen, energy: true, job: job(code('var<uniform> own: Hole', 'fall', 'hole_view(d, own)'), Float32Array.from(fallRows(p.state(f.r), f.a, 28)), true) }; }),
  ...old.warp.map(w => ({ name: `bubble ${w.v}`, seen: w.seen, job: job(code('var<storage, read> round_tab: array<vec2f>', 'round', 'round_view(d, Round(vec3f(1.0, 0.0, 0.0), -1.0))'), warpTable(w.v)) })) ];
let bad = 0;
(await runWgsl(cases.map(c => c.job))).forEach((b, k) => {
  const v = new Float32Array(b), c = cases[k], way = [], g = []; let dark = 0;
  c.seen.forEach((t, i) => { const o = v.subarray(4 * i, 4 * i + 4), seen = c.energy && o[3] ? 1 / o[3] : o[3]; if ((seen > 0) !== (t[3] > 0)) { if (t[3] > 2e-3) dark++; return; } if (!seen) return; way.push(Math.hypot(o[0] - t[0], o[1] - t[1], o[2] - t[2])); g.push(Math.abs(seen / t[3] - 1)); });
  const at = (a, q) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * q)]; console.log(`${c.name}: ways half under ${at(way, .5).toExponential(1)}, worst ${at(way, 1).toExponential(1)}; g half ${at(g, .5).toExponential(1)}, worst ${at(g, 1).toExponential(1)}; other fate ${dark}`); if (dark || at(way, .5) > 1e-4 || at(way, 1) > 1e-2 || at(g, .5) > 1e-3) bad++;
});
console.log(bad ? `${bad} out of tolerance` : 'All within: ways 1e-4 rad for half and 1e-2 for the worst, g 1e-3 for half'); process.exit(bad ? 1 : 0);
