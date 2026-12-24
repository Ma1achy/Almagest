// Inputs and CPU answers for parity.mjs: crafted density, small bodies and the second front pair of one made-up region.
import { craftDensity, craftGas, sweptGas } from '../../../src/photometric/physics/nebular/crafted';
import { craftRay } from '../../../src/photometric/physics/nebular/crafted-front';
import { buildFrontMap, octDecode } from '../../../src/photometric/physics/nebular/front';
import { STIR_N, stirTile } from '../../../src/photometric/physics/nebular/stir';
import { youngAt } from '../../../src/photometric/physics/nebular/young';
import { VT_HII_BUILD_WGSL } from '../../../src/photometric/volume/fill';
import { packCraft } from '../../../src/photometric/volume/crafted-gpu';
import craftGasSrc from '../../../src/shaders/photometric/volume/crafted-gas.wgsl?raw';
import craftMarchSrc from '../../../src/shaders/photometric/volume/crafted-march.wgsl?raw';
import { tileReader } from './region';

const gas = (d: readonly number[], r: number) => 300 * Math.exp(0.8 * [0, 1, 2].reduce((s, a) => s + Math.sin(r * d[a]! * (0.7 + 0.4 * a) + a), 0) - 0.6);
const map = buildFrontMap({ q: 5e49, ageMyr: 0.8, rMax: 30 }, gas, 64, 64), tile = tileReader(), N = 64;
const craft = craftGas({ seed: 1719, key: 3, ageMyr: 0.8, meanR: map.meanR, front: () => map.meanR, swept: sweptGas(map) }), rows = packCraft(craft, { bodies: [], caught: 0 });
// Points in and round the pieces; bodies at random points of their own frames.
let s = 7; const u = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const pts: number[] = [], want: number[] = [], out = { n: 0, radius: 1, gap: 0 };
for (let i = 0; i < 4096; i++) {
  const p = craft.pieces[i % craft.pieces.length]!, g = p.segments[Math.floor(u() * p.segments.length)]!, f = u(), width = i & 1 ? 0.004 : 0.08 * u();
  const q = [0, 1, 2].map(a => Math.fround(g.a[a]! + (g.b[a]! - g.a[a]!) * f + 3 * (u() - 0.5) * g.ra));
  craftDensity(craft, tile, q, Math.fround(width), out);
  pts.push(...q, width); want.push(out.n, out.radius, out.gap, 0);
}
const small: number[] = [], smallWant: number[] = [], y = new Float64Array(3);
for (let i = 0; i < 3072; i++) {
  const k = i % 3, seed = Math.fround(Math.floor(u() * 8) / 8 + 0.03), shape = Math.fround([4, 0.02, 0.6][k]!), r = [1.6, 0.05, 1.2][k]!, p = [(k === 0 ? 5 * u() - 3.5 : (2 * u() - 1) * [0, 1, 1.2][k]!), r * (2 * u() - 1), r * (2 * u() - 1)].map(Math.fround);
  youngAt(k, seed, shape, p[0]!, p[1]!, p[2]!, y); small.push(...p, k, seed, shape, 0, 0); smallWant.push(y[0]!, y[1]!, y[2]!, 0);
}
const pair: number[] = [], ids = craft.pieces.map((_, i) => i), ray = new Float64Array(4), front: number[] = [];
let total = 0;
const solid = Array.from({ length: N * N }, (_, t) => { const x = 2 * (t % N + 0.5) / N - 1, v = 2 * (Math.floor(t / N) + 0.5) / N - 1, z = 1 - Math.abs(x) - Math.abs(v), q = z < 0 ? [1 - Math.abs(v), 1 - Math.abs(x), z] : [x, v, z]; const w = Math.hypot(...q) ** -3; total += w; return w; });
for (let t = 0; t < N * N; t++) {
  const d = octDecode((t % N + 0.5) / N, (Math.floor(t / N) + 0.5) / N), R = map.R[t]!;
  craftRay(craft, tile, d, Math.sqrt(4 * Math.PI * solid[t]! / total), map.meanR, map.nII, R, ids, ray);
  const c = ray[0]! >= R ? 0 : ray[3]!; front.push(Math.log(R / map.meanR));
  pair.push(...(c ? [c * Math.log(ray[0]! / map.meanR), c * Math.log(ray[1]! / map.meanR), c * Math.log(ray[2]! / map.meanR), c] : [0, 0, 0, 0]));
}
const t0 = stirTile(1.33), n = STIR_N + 1, stir: number[] = [];
for (let i = 0; i < n ** 3; i++) { const o = i % n % STIR_N + STIR_N * (Math.floor(i / n) % n % STIR_N + STIR_N * (Math.floor(i / n / n) % STIR_N)); for (let c = 0; c < 4; c++) stir.push(+t0[4 * o + c]!.toFixed(6)); }
const bodies = craftMarchSrc.slice(craftMarchSrc.indexOf('fn crf_noise'), craftMarchSrc.indexOf('// Rows: place'));
const probe = `@group(0) @binding(0) var<storage, read> vt_tables: array<vec4f>;
@group(0) @binding(1) var t_stir: texture_3d<f32>;
@group(0) @binding(2) var s_vt: sampler;
@group(0) @binding(3) var<storage, read> pts: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> res: array<vec4f>;
fn vt_stir(u: vec3f, layer: f32) -> vec4f { return textureSampleLevel(t_stir, s_vt, (fract(u) * 64.0 + 0.5) / 65.0, 0.0); }
${craftGasSrc}
${bodies}
@compute @workgroup_size(64) fn gas(@builtin(global_invocation_id) id: vec3u) { let q = pts[id.x]; let s = crf_density(0u, ${2 ** craft.pieces.length - 1}u, q.xyz, q.w); res[id.x] = vec4f(s.n, s.radius, s.gap, 0.0); }
@compute @workgroup_size(64) fn small(@builtin(global_invocation_id) id: vec3u) {
  let a = pts[2u * id.x]; let b = pts[2u * id.x + 1u]; var s = vec3f(0.0);
  if (a.w == 0.0) { s = crf_drop(b.x, b.y, a.xyz); } else if (a.w == 1.0) { s = crf_jet(b.x, b.y, a.xyz); } else { s = crf_bubble(b.x, b.y, a.xyz); }
  res[id.x] = vec4f(s, 0.0);
}`;
process.stdout.write(JSON.stringify({ probe, build: VT_HII_BUILD_WGSL, rows: Array.from(rows), stir, stirN: n, pts, want, small, smallWant, pair, front, N, meanR: map.meanR, nII: map.nII }));
