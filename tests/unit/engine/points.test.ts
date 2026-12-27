// Things so far that they are points of light (src/engine/surface/points*). The shaders are run by the wgsl_reflect interpreter; no graphics chip has run them.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { cameraFocalPx } from '../../../src/core/camera';
import { lightAtPoint } from '../../../src/engine/body/light-at-point';
import { FramesNow, seen, type Seen } from '../../../src/engine/items';
import type { AnyKind } from '../../../src/engine/kind';
import { matterAt } from '../../../src/engine/matter/compose';
import { matterSkin, matterSun } from '../../../src/engine/matter/light';
import { MatterTable } from '../../../src/engine/matter/table';
import type { V3 } from '../../../src/core/matter-types';
import { headOf, worldOf } from '../../../src/engine/surface/frame';
import { newFields } from '../../../src/engine/fields/stubs';
import { pointsCode, spotsCode } from '../../../src/engine/surface/pipes';
import { POINT, Points, farOnes, whiteOf, type Far } from '../../../src/engine/surface/points';
import { asPoint, pick } from '../../../src/engine/choose';
import { Things } from '../../../src/engine/things';
import { template } from '../../../src/kinds/template/index';
import { BANDS, device, host, later, stage } from './stage';

const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function lone(dist: number, kind: AnyKind = template) {
  const s = stage(dist), x = new Things(); x.index.put(s.cell, kind, [s.ball(0)]);
  return { ...s, focal: cameraFocalPx(s.camera), it: seen([...x.index.all()][0]!, new FramesNow(s.camera, s.frames))! };
}
/** What points.wgsl makes of them: the rows with their three last words written. */
function lit(s: ReturnType<typeof lone>, far: Far[], places = 96, balls = s.frame.balls) {
  const p = new Points(device().dev), table = new MatterTable();
  p.write(far, x => headOf(x, worldOf(x, s.scene, s.frame), s.frame, newFields().seal(), s.frames), () => 0, () => 1, m => table.add(m));
  const rows = (p as unknown as { words: Uint32Array }).words, view = new Float32Array([640, 400, s.focal, 1e-9, 0, 0, .02, 0]), sun = new Uint32Array(1024); sun[3] = 0xffff00;
  new Uint32Array(view.buffer).set([s.frame.order.length, s.frame.sourceRow.length], 4);
  // The interpreter cannot compare with a depth texture; there is no sun view here, so that part is not reached (sun.test.ts has it), and it takes `bitcast<vec4f>(..).xyz` for four numbers: heat is left out.
  const code = pointsCode().replaceAll('0xffffffffu', '0xffff00u').replace('PLACES = 96u', `PLACES = ${places}u`).replace(/fn view_share\([\s\S]*?\n\}/, 'fn view_share(p: vec3f, n: vec3f, src: u32) -> f32 { return 1.0; }').replace(/fn planck\([\s\S]*?\n\}/, 'fn planck(ln_kelvin: f32) -> vec3f { return vec3f(0.0); }');
  const words = table.words(BANDS).map(w => w === 0xffffffff ? 0xffff00 : w);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('points_lit', [far.length, 1, 1], { 0: { 0: new Uint32Array(view.buffer), 1: balls, 2: s.frame.sources, 3: s.frame.pairs, 4: s.frame.cover, 5: rows, 6: words, 13: sun, 15: new Float32Array(20000) } });
  return far.map((_, i) => POINT.read(rows, i * POINT.words) as { bare: number[]; hazed: number[]; omega: number });
}

describe('which things are points', () => {
  it('the mesh and the point share a thing without a step, from three pixels of radius to one and a half', () => {
    const { it: x, focal } = lone(100), at = (px: number): Seen => ({ ...x, at: [0, 0, -x.entry.reachM * focal / px], originM: x.entry.reachM * focal / px });
    expect([asPoint(at(3.01), focal), asPoint(at(3), focal), asPoint(at(1.5), focal), asPoint(at(.01), focal)]).toEqual([0, 0, 1, 1]);
    let last = 0; for (let px = 3; px > 1.5; px -= .01) { const a = asPoint(at(px), focal); expect(a).toBeGreaterThanOrEqual(last); expect(a - last).toBeLessThan(.012); last = a; }
  });
  it('one that has the mesh in full is no point, one under it is no mesh, and a kind that cannot be a point is left out as before', () => {
    const near = lone(50), far = lone(20000), bare = lone(20000, { ...template, point: undefined } as AnyKind);
    expect(farOnes([near.it], near.camera, near.focal)).toHaveLength(0); expect(pick([near.it], near.camera, near.focal).items).toHaveLength(1);
    expect(farOnes([far.it], far.camera, far.focal)).toHaveLength(1); expect(pick([far.it], far.camera, far.focal)).toMatchObject({ items: [], small: 0 });
    expect(farOnes([bare.it], bare.camera, bare.focal)).toHaveLength(0); expect(pick([bare.it], bare.camera, bare.focal)).toMatchObject({ items: [], small: 1 });
  });
  it('goes out only when it covers next to nothing, and stands at its middle, not at its origin', () => {
    const s = lone(20000), away = (m: number): Seen => ({ ...s.it, at: [0, 0, -m], originM: m }), share = (m: number) => farOnes([away(m)], s.camera, s.focal)[0]?.share ?? 0;
    expect(share(2e5)).toBe(1); let m = 2e5; while (share(m) === 1) m *= 1.02; const from = m; while (share(m) > 0) m *= 1.02; expect(m / from).toBeGreaterThan(1.3); expect(Math.PI * (s.focal / from) ** 2).toBeLessThan(1.1e-6);
    const long = lone(20000, { ...template, point: r => ({ ...template.point!(r), at: [0, 0, 23] }) } as AnyKind), f = farOnes([long.it], long.camera, long.focal)[0]!; f.seen.at.forEach((x, k) => expect(x - long.it.at[k]!).toBeCloseTo(23 * long.it.axes[2][k]!, 3));
  });
});

describe('its light', () => {
  const s = lone(20000), ball = farOnes([s.it], s.camera, s.focal)[0]!, world = worldOf(s.it, s.scene, s.frame), c = s.frame.eyeKm[world]!, high = s.frame.order[world]!.radiusM / 1e3 + .5;
  /** The same thing over some place of the world, 500 m up, on the side of the first sun: from the eye the ways there lie at every angle to the light. */
  const sun = unit(s.frame.eyeKm[s.frame.sourceRow[0]!]!.map((x, k) => x - c[k]!) as unknown as V3), e1 = unit(cross(sun, [.3, .5, -.8])), e2 = cross(sun, e1);
  const put = (d: V3, form = ball.form): Far => { const at = c.map((x, k) => (x + high * d[k]!) * 1e3) as unknown as V3; return { ...ball, form, seen: { ...ball.seen, at, originM: Math.hypot(...at) } }; };
  const ways = [[1, 0, .4], [-1, 0, .4], [0, 1, .4], [0, -1, .4], [0, 0, 1]].map(([a, b, h]) => unit([0, 1, 2].map(k => a! * e1[k]! + b! * e2[k]! + h! * sun[k]!) as unknown as V3));

  it('of a ball is the sum over its lit side, by the law of the mesh, at every phase', () => {
    const dark = s.frame.balls.slice(); dark.fill(0, 32 * world + 16, 32 * world + 19);   // no light from the ground
    const got = lit(s, ways.map(d => put(d)), 96, dark), many = lit(s, ways.map(d => put(d)), 600, dark);
    got.forEach((g, i) => {
      const { at, originM } = put(ways[i]!).seen, d = unit(at), over = [...ways[i]!] as [number, number, number], e = unit(cross(Math.abs(d[2]) < .9 ? [0, 0, 1] : [1, 0, 0], d)), h = cross(d, e);
      let sum = 0; const N = 6000, suns = s.frame.sourceRow.map((_, k) => lightAtPoint(s.frame, world, over, k));
      for (let j = 0; j < N; j++) {
        const z = (j + .5) / N, a = 2.39996323 * j, r = Math.sqrt(1 - z * z), n = [0, 1, 2].map(k => r * Math.cos(a) * e[k]! + r * Math.sin(a) * h[k]! - z * d[k]!) as unknown as V3;
        const skin = matterSkin({ ...matterAt(ball.form.material, n, [0, 0, 1], 2, { edge: 0, own: .5, up: 0, age: 0 }), rough: .6, n }, BANDS);
        for (const l of suns) sum += matterSun(skin, l.dir, l.width, d.map(x => -x) as unknown as V3)[1] * l.light[1] * 2 * z / N;
      }
      const sunOnly = sum * Math.PI / originM ** 2;
      expect(sunOnly).toBeGreaterThan(0); expect(Math.abs(g.bare[1]! / sunOnly - 1)).toBeLessThan(.06); expect(many[i]!.bare[1]! / sunOnly).toBeGreaterThan(.99); expect(many[i]!.bare[1]! / sunOnly).toBeLessThan(1.01); expect(g.omega).toBeCloseTo(Math.PI / originM ** 2, 18); expect(g.hazed).toEqual(g.bare);
    });
  }, 60000);
  it('needs no more than ninety-six places, of a flat thing too', () => {
    const flat = { ...ball.form, halfM: [30, 3, 22] as V3 }, all = ways.flatMap(d => [put(d), put(d, flat)]), few = lit(s, all), many = lit(s, all, 600), most = Math.max(...many.map(m => m.bare[1]! / m.omega));
    few.forEach((f, i) => { expect(f.omega).toBe(many[i]!.omega); expect(Math.abs(f.bare[1]! - many[i]!.bare[1]!) / f.omega).toBeLessThan(.04 * most); });
  }, 120000);
  it('of a third of an outline is a third', () => { const [a, b] = lit(s, [put(ways[0]!), put(ways[0]!, { ...ball.form, filled: 1 / 3 })]); expect(b!.bare[1]! / a!.bare[1]!).toBeCloseTo(1 / 3, 5); expect(b!.omega / a!.omega).toBeCloseTo(1 / 3, 5); });
  it('fits into the half floats it is added up in', () => { const w = whiteOf([ball], s.frame, 1 / s.focal ** 2), g = lit(s, ways.map(d => put(d))); for (const x of g) for (const v of x.bare) expect(v / x.omega / s.focal ** 2 / w).toBeLessThan(5); });
  it('is spread over the pixels so that their sum is the same wherever it lies between them', () => {
    const out = new Float32Array(20); new WgslExec(new WgslParser().parse(`${spotsCode().match(/fn spline[\s\S]*?\n\}/)![0]}
@group(0) @binding(0) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let o = f32(id.x) / 20.0; out[id.x] = spline(o + 1.0) + spline(o) + spline(o - 1.0) + spline(o - 2.0); }`)).dispatchWorkgroups('main', [20, 1, 1], { 0: { 0: out } });
    out.forEach(x => expect(x).toBeCloseTo(1, 5));
  });
});

describe('the host', () => {
  it('draws a far ball as a point without its mesh, both on the way, and makes nothing of it near by', async () => {
    const run = async (dist: number) => { const s = stage(dist), t = host(s); t.things.put(s.cell, template, [s.ball(0)]); t.write(); await later(); t.write(); t.h.encode(t.enc); return t; };
    const focal = lone(100).focal, near = await run(100), mid = await run(1.1455 * focal / 2.2), far = await run(20000), has = (t: typeof near, l: string) => t.log.some(x => x === l);
    expect(near.made.some(x => /^points,/.test(x ?? ''))).toBe(false); expect([near, mid, far].map(t => [t.h.state.points, t.h.state.drawn])).toEqual([[0, 1], [1, 1], [1, 0]]);
    for (const t of [mid, far]) { expect(has(t, 'light points lit')).toBe(true); expect(t.log.filter(x => x === 'see points seen')).toHaveLength(8); expect(has(t, 'use points, join')).toBe(true); expect(has(t, 'use items, join')).toBe(false); }
    expect(has(near, 'use items, join')).toBe(true); expect(far.log.some(x => x.startsWith('draw 960'))).toBe(false); expect(far.h.ready).toBe(true);
  });
});
