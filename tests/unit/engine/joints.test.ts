// Joints (src/engine/joints.ts): parts of a thing that move against one another, from its record and the clock.
import { describe, expect, it } from 'vitest';
import { JOINT_WORDS, jointed, setJoint, turned } from '../../../src/engine/joints';
import { kind } from '../../../src/engine/kind';
import type { V3 } from '../../../src/engine/matter/types';
import { Residents } from '../../../src/engine/surface/residents';
import { Things } from '../../../src/engine/things';
import { phase, rate, steps, type Moment } from '../../../src/universe/clock';
import { posed } from './pose';
import { BANDS, device, host, later, stage } from './stage';

const BEAT = rate(4), swing = (t: Moment) => Math.sin(2 * Math.PI * phase(t, BEAT)), about = (a: number) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)] as const;
/** An arm of two halves, 1 m each, on x: the second bends at the elbow. One triangle at each end, and one that hangs on both. */
const arm = kind({
  id: 'test-arm', under: ['body'], reachM: () => 3, row: { fixed: { a: 'f32' } }, fixed: () => ({ a: 1 }), levels: [{ error: () => ({ lengthM: 1, light: 0 }), corners: 9, bytes: () => 0 }],
  joints: { count: (_: { bend: number }) => 2, at: (r, t, out) => { setJoint(out, 0, [0, 0, 0, 1], [0, 0, 0], [0, 0, .1]); setJoint(out, 1, about(r.bend * swing(t)), [1, 0, 0], [0, 0, .1]); } },
  gpu: { wgsl: `fn test_arm_pose(it: Head, piece: u32, v: u32) -> Vertex {
  let x = f32(v / 3u); let p = vec3f(x, 0.1 * f32(v % 3u), 0.0);
  let s = skinned(it, p, vec3f(0.0, 0.0, 1.0), vec4u(0u, 1u, 7u, 7u), vec4f(1.0 - 0.5 * x, 0.5 * x, 0.0, 0.0));
  return Vertex(s.p, s.n, vec2f(0.0), 0u, 0.0, 0.5);
}
fn test_arm_matter(it: Head, h: Hit, fp: f32) -> Matter { return mat_at(0u, h.p, h.n, fp, Cause(0.0, 0.5, 1.0, 0.0)); }` },
});
const item = (bend: number) => ({ n: 0, place: { frame: 'x', offset: [0, 0, 0] as V3, turn: [0, 0, 0, 1] as const }, data: { bend } }) as never;

describe('joints', () => {
  it('turn about their pivot, then move', () => {
    const out = new Float32Array(16); setJoint(out, 1, about(Math.PI / 2), [1, 0, 0], [0, 0, .1], 2);
    jointed(out, 1, [1, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo([1, 0, .1][i]!, 6)); jointed(out, 1, [2, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo([1, 0, -1.9][i]!, 6));
  });
  it('move the corners in the shader as they do here, a skin over two parts by their shares, at every moment', () => {
    for (const s of [0, 1, 2.5]) {
      const t = steps(s), out = new Float32Array(16); arm.joints!.at({ bend: 1.2 }, t, out); const got = posed(arm, item(1.2), 0, 1, 99, 0, t)[0]!;
      got.forEach((c, v) => {
        const x = Math.floor(v / 3), p: V3 = [x, .1 * (v % 3), 0], a = jointed(out, 0, p), b = jointed(out, 1, p), w = .5 * x; c.p.forEach((q, i) => expect(q).toBeCloseTo((1 - w) * a[i]! + w * b[i]!, 5));
        if (x === 2) turned([0, 0, 1], about(1.2 * swing(t))).forEach((q, i) => expect(c.n[i]).toBeCloseTo(q, 5)); expect(Math.hypot(...c.n)).toBeCloseTo(1, 5);
      });
    }
  });
  it('lie in the pool with their thing, are written anew only when the clock has moved, and give their room back', () => {
    const things = new Things(), s = stage(20); things.index.put(s.cell, arm, [{ ...s.ball(0), data: { bend: 1 } }]); const entry = [...things.index.all()][0]!, r = new Residents(device().dev, 8, () => 0), used = r.pool.usedWords, now = (x: { jointsAt: number }) => [...new Float32Array(r.pool.words.buffer, 4 * x.jointsAt, 2 * JOINT_WORDS)];
    const a = r.item(entry, 0n, BANDS, 'b')!, at0 = now(a); expect(a.joints).toBe(2); r.item(entry, 0n, BANDS, 'b'); expect(now(a)).toEqual(at0);
    const b = r.item(entry, steps(1), BANDS, 'b')!; expect(b).toBe(a); expect(now(b)).not.toEqual(at0); r.item(entry, 0n, BANDS, 'b'); expect(now(a)).toEqual(at0);
    for (let i = 0; i < 600; i++) r.next(); expect(r.counts.items).toBe(0); expect(r.pool.usedWords).toBe(used);
  });
  it('move the shadow too', async () => {
    // The bones move while the thing stands where it stood: only the clock says so.
    const { template } = await import('../../../src/kinds/template/index'), s = stage(8), t = host(s), limp = { ...template, joints: { count: () => 1, at: (_: unknown, m: Moment, out: Float32Array) => setJoint(out, 0, about(swing(m))) } } as never;
    t.things.put(s.cell, limp, [s.ball(0)]); t.write(); await later(); t.write(); await later(); t.write(); t.h.encodeSun(t.enc); t.write(); expect(t.h.shades).toBe(false); s.scene.time = steps(1); t.write(); expect(t.h.shades).toBe(true);
  });
});
