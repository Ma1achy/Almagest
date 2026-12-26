// A ray meets a region where it passes its own ball or its complex's cloud, and gathered gas where that is changed: nowhere else is it
// sent to ks_prim, and nothing that adds light or dust is left out.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import gather from '../../src/engine/volume/shaders/gather.wgsl?raw';
import march from '../../src/kinds/nebula/shaders/hii-march.wgsl?raw';
import asks from '../../src/engine/volume/shaders/march/asks.wgsl?raw';
import { lcg } from './vt-fixture';

const fn = (code: string, name: string) => { const m = new RegExp(`^fn ${name}\\([\\s\\S]*?^\\}`, 'm').exec(code); if (!m) throw Error(name); return m[0]; }, rnd = lcg(3);

it('takes the way through both balls of a region, and none where a ray passes between them', () => {
  const N = 400, asked = new Float32Array(12 * N), out = new Float32Array(2 * N).fill(NaN), own = 60, giant = 100, at = [560, 120, -90];
  for (let i = 0; i < N; i++) { const to = i % 3 === 0 ? [0, 0, 0] : i % 3 === 1 ? at : [at[0]! * .5, at[1]! * .5, 0], o = [0, 1, 2].map(() => 3000 * (rnd() - .5)), d = to.map((x, k) => x + 220 * (rnd() - .5) - o[k]!); asked.set([...o, 0, ...d.map(x => x / 1000), 0], 12 * i); }
  const code = `const HII_GIANT: u32 = 0u;\nconst HII_GIANT_GAS: u32 = 1u;
@group(0) @binding(0) var<storage, read_write> out: array<vec2f>;
@group(0) @binding(1) var<storage, read> asked: array<vec4f>;
@group(0) @binding(2) var<storage, read> vt_tables: array<vec4f>;
fn hii_own(row: u32) -> f32 { return ${own}.0; }
${fn(march, 'hii_ball')}\n${fn(march, 'hii_chord_of')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = hii_chord_of(0u, asked[3u * id.x].xyz, asked[3u * id.x + 1u].xyz); }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', N, { 0: [out, asked, Float32Array.of(...at, 30, .04, giant, 0, 0)] });
  let met = 0, missed = 0;
  for (let i = 0; i < N; i++) {
    const o = asked.slice(12 * i, 12 * i + 3), d = asked.slice(12 * i + 4, 12 * i + 7); let first = Infinity, last = -Infinity;
    for (let t = -3000; t < 6000; t += 2) { const p = [0, 1, 2].map(k => o[k]! + t * d[k]!); if (Math.hypot(...p) < own || Math.hypot(...p.map((x, k) => x - at[k]!)) < giant) { first = Math.min(first, t); last = Math.max(last, t); } }
    const [a, b] = [out[2 * i]!, out[2 * i + 1]!];
    if (first <= last) { met++; expect(a).toBeLessThanOrEqual(first + .01); expect(b).toBeGreaterThanOrEqual(last - .01); expect(first - a).toBeLessThan(2.1); expect(b - last).toBeLessThan(2.1); } else { missed++; expect(b - a).toBeLessThan(80); }
  }
  expect(met).toBeGreaterThan(100); expect(missed).toBeGreaterThan(40);
});

it('leaves out gathered gas only where its density is changed by less than a two hundredth', () => {
  const N = 300, out = new Float32Array(2 * N).fill(NaN), pull = 33.5, reach = 100;
  const code = `${/^const GK_LEAST.*$/m.exec(gather)![0]}
@group(0) @binding(0) var<storage, read_write> out: array<vec2f>;
${fn(gather, 'gk_law')}\n${fn(gather, 'gk_shows')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let y = ${reach}.0 * (f32(id.x) + 0.5) / ${N}.0;
  let law = gk_law(${pull}, ${reach}.0, y * y);
  let dense = 1.0 + law.x * law.y * (2.0 * law.y / (1.0 + law.z) - 6.0 * (1.0 - law.y)) / (3.0 * y);
  out[id.x] = vec2f(dense, select(0.0, 1.0, gk_shows(${pull}, ${reach}.0, y)));
}`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', N, { 0: [out] });
  let left = false;
  for (let i = 0; i < N; i++) { if (!out[2 * i + 1]) { left = true; expect(Math.abs(out[2 * i]! - 1)).toBeLessThan(.005); } else expect(left, 'nothing is changed again farther out').toBe(false); }
  expect(out[1]).toBe(1); expect(left).toBe(true);
});

it('sorts by the rules the kernel itself draws by', () => {
  const sorter = fn(asks, 'ks_node_asks');
  for (const rule of ['hii_chord_of(', 'gk_shows(', 'VT_CLOUD_LEAST']) expect(sorter).toContain(rule);
  expect(fn(gather, 'gk_begin')).toContain('gk_shows('); expect(fn(march, 'hii_begin')).toContain('hii_chord_of(');
});
