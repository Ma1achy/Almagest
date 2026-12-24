// The thin dust round a galaxy ends at an ellipsoid. It fades towards it, and the mean of that fade over a piece of a ray is exact, in the
// shader and in its twin; with the switch off the cut is the old hard one.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { SAMPLE_WGSL as sampleSrc } from '../../src/photometric/volume/sample-wgsl';
import { VtTwin } from '../../src/photometric/volume/sample-twin';

type V3 = [number, number, number];
const twin = (w: number) => Object.assign(Object.create(VtTwin.prototype), { sysRow: 0, row: () => [4.8, 0.1, 0.78, w] }) as VtTwin;
const rays: [V3, V3][] = [[[0, -9, 0.4], [0.05, 1, 0]], [[-9, 0.2, 1.05], [1, 0, 0.004]], [[1, 1, 30], [0.02, 0, -1]], [[300, -20, 9], [-1, 0.07, -0.029]]];

it('is the mean of the fade along a chord, and leaves the old cut with its switch off', () => {
  const soft = twin(1.15), hard = twin(-1.15);
  let light = 0;
  for (const [o, d] of rays) {
    const c = soft.haloChord(o, d); expect(c[1]).toBeGreaterThan(c[0]); expect(hard.haloChord(o, d)).toEqual(c);
    for (const [a, b] of [[0, 1], [0, 0.1], [0.3, 0.8], [0.93, 1]] as const) {
      const ta = c[0] + a * (c[1] - c[0]), tb = c[0] + b * (c[1] - c[0]), n = 4000;
      let mean = 0; for (let i = 0; i < n; i++) { const t = ta + (i + 0.5) / n * (tb - ta); mean += soft.haloInside(o.map((x, k) => x + d[k]! * t) as V3) / n; }
      expect(Math.abs(soft.haloFade(d, c, ta, tb) - mean)).toBeLessThan(1e-5); expect(hard.haloFade(d, c, ta, tb)).toBe(1);
      light += mean;
    }
  }
  expect(light).toBeGreaterThan(0);
});
it('reaches the rim without a step or a corner', () => {
  // Column of the fading ellipsoid beside its rim, by height of a level ray: its slope goes to 0, where the hard cut's grows without end.
  const col = (w: number, z: number) => { const t = twin(w), o: V3 = [0, -9, 0.1 + z], d: V3 = [0, 1, 0], c = t.haloChord(o, d); return c[1] > c[0] ? (c[1] - c[0]) * t.haloFade(d, c, ...c) : 0; };
  const slope = (w: number, near: number) => (col(w, 1.15 - near) - col(w, 1.15)) / near / col(w, 0);
  expect(slope(1.15, 1e-3)).toBeLessThan(0.2); expect(slope(1.15, 1e-5) / slope(1.15, 1e-3)).toBeCloseTo(0.1, 1); expect(slope(-1.15, 1e-5) / slope(-1.15, 1e-3)).toBeCloseTo(10, 0);
});
it('is the same in the shader', () => {
  const grab = (name: string) => { const i = sampleSrc.indexOf(`fn ${name}(`); return sampleSrc.slice(i, sampleSrc.indexOf('\n}\n', i) + 3).replaceAll('vt_tables[vt_systems[sys].tables.x + VT_SYS_HALO]', 'row'); };
  const parts = rays.flatMap(([o, d]) => [[0, 1], [0.3, 0.8]].map(p => [...o, p[0]!, ...d, p[1]!])), out = new Float32Array(4 * parts.length);
  new WgslExec(new WgslParser().parse(`const row: vec4f = vec4f(4.8, 0.1, 0.78, 1.15);
${['vt_halo_inside', 'vt_halo_fade', 'vt_halo_chord'].map(grab).join('')}
@group(0) @binding(0) var<storage, read> q: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> res: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let o = q[2u * id.x]; let d = q[2u * id.x + 1u];
  let c = vt_halo_chord(0u, o.xyz, d.xyz);
  let a = mix(c.x, c.y, o.w); let b = mix(c.x, c.y, d.w);
  res[id.x] = vec4f(vt_halo_fade(0u, d.xyz, c, a, b), vt_halo_inside(0u, o.xyz + 0.5 * (a + b) * d.xyz), 0.0, 0.0);
}`)).dispatchWorkgroups('main', [parts.length, 1, 1], { 0: [new Float32Array(parts.flat()), out] });
  parts.forEach((p, i) => {
    const o = p.slice(0, 3) as V3, d = p.slice(4, 7) as V3, t = twin(1.15), c = t.haloChord(o, d), at = (u: number) => c[0] + u * (c[1] - c[0]), a = at(p[3]!), b = at(p[7]!);
    expect(out[4 * i]!).toBeCloseTo(t.haloFade(d, c, a, b), 3);
    expect(out[4 * i + 1]!).toBeCloseTo(t.haloInside(o.map((x, k) => x + d[k]! * 0.5 * (a + b)) as V3), 2);
  });
});
