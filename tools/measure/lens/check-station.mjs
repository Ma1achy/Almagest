// The station on the software adapter against the old program's light (tests/unit/engine/render/light/lens/view/station.json): node tools/measure/lens/check-station.mjs
import { readFileSync } from 'node:fs';
import { runWgsl, wgsl } from './run-wgsl.mjs';
const root = new URL('../../..', import.meta.url).pathname, o = JSON.parse(readFileSync(root + 'tests/unit/engine/render/light/lens/view/station.json', 'utf8')), n = o.ways.length;
// B_nu in the old program's units, at its three wavelengths
const code = `@group(0) @binding(0) var<storage, read> ways: array<vec4f>;\n@group(0) @binding(1) var<uniform> S: Station;\n@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
fn heat(T: f32) -> vec3f { let um = vec3f(${o.um}); let x = 14387.769 / (um * T); return 3.9728917e-4 / (um * um * um) / (exp(min(x, vec3f(80.0))) - 1.0); }
${wgsl(root + 'src/engine/render/light/lens/view/station.wgsl')}
@compute @workgroup_size(4) fn main(@builtin(global_invocation_id) i: vec3u) { if (i.x < ${n}u) { let w = ways[i.x]; out[i.x] = station_light(S, S.eye, w.xyz, S.back.w, w.w); } }`;
const [b] = await runWgsl([{ code, entry: 'main', groups: [Math.ceil(n / 4), 1, 1], out: { binding: 2, bytes: 16 * n }, buffers: [{ binding: 0, data: Float32Array.from(o.ways.flat()) }, { binding: 1, uniform: true, data: Float32Array.from([...o.eye, o.light, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, o.pixel, ...o.sun, 0, ...o.um, 0]) }] }]);
const v = new Float32Array(b); let sum = 0, off = 0, met = 0, other = 0, far = 0;
for (let i = 0; i < n; i++) { const t = o.seen[i], here = v[4 * i + 3] > .5, there = t[3] === 0; if (here !== there) { other++; continue; } if (!here) continue; met++; sum += t[1]; off += Math.abs(v[4 * i + 1] - t[1]); if (Math.abs(v[4 * i + 1] / t[1] - 1) > .05) far++; }
console.log(`rays ${n}, on the station ${met}, other fate ${other}; mean difference of light ${(100 * off / sum).toFixed(2)} %, rays over 5 % off ${far}`); process.exit(met > 100 && other <= 4 && off / sum < .03 ? 0 : 1);
