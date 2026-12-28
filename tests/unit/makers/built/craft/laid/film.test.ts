import { jointPositionM } from '../../../../engine/render/motion/joint-position';
import { expect, it } from 'vitest';
import { filmBy } from '../../../../../../src/engine/simulate/things/laid-kind';
import { turned } from '../../../../../../src/engine/run/things/joints';

type V3 = [number, number, number];
const turn = (a: number, z: V3): [number, number, number, number] => { const l = Math.hypot(...z), s = Math.sin(a / 2) / l; return [z[0] * s, z[1] * s, z[2] * s, Math.cos(a / 2)]; };
const rows = (q: [number, number, number, number], at: V3, size: number) => { const x = turned([1, 0, 0], q), y = turned([0, 1, 0], q), z = turned([0, 0, 1], q); return [0, 1, 2].flatMap(k => [size * x[k]!, size * y[k]!, size * z[k]!, at[k]!]); };
const put = (m: number[], p: V3): V3 => [0, 1, 2].map(k => m[4 * k]! * p[0] + m[4 * k + 1]! * p[1] + m[4 * k + 2]! * p[2] + m[4 * k + 3]!) as V3;
it('a thing on film lies at each moment where its matrices put it, also on axes that lie elsewhere', () => {
  const m = [rows(turn(0.7, [1, 2, 0.4]), [3, -1, 0.5], 0.4), rows(turn(1.9, [0, 1, 1]), [3.2, -1.4, 0.9], 0.4), rows(turn(3.1, [1, 0, 0]), [2.5, 0, 0], 0.4)], by: V3 = [10, 20, -5], f = filmBy(3, m, by); expect(f.at.length).toBe(24);
  for (let i = 0; i < 3; i++) for (const p of [[0, 0, 0], [1, 0.3, -0.2], [-0.4, 2, 1]] as V3[]) {
    const lain = put(m[0]!, p).map((v, k) => v + by[k]!) as V3, is = jointPositionM(Float32Array.from(f.at), i, lain), was = put(m[i]!, p); is.forEach((v, k) => expect(Math.abs(v - was[k]! - by[k]!)).toBeLessThan(2e-5));
  }
});
