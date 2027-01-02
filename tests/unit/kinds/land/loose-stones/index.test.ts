import { expect, it } from 'vitest';
import { OFF } from '../../../../../src/kinds/land/loose-stones/index';
import { share } from '../../../../../src/engine/run/things/ground/strewn';
import { LIBRARY, POINT_WORDS, SHAPES, SWELL, cut, plainWay, pointsOf, way } from '../../../../../src/kinds/land/loose-stones/shape';
import { ballCorner } from '../../../../../src/engine/simulate/surface/ball';
import type { Vector3 } from '../../../../../src/core/physics/matter/types';

const unit = (v: number[]): Vector3 => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as Vector3; };
it('a level is off by no more than it says', () => {
  const ways = [(s: number, d: Vector3) => plainWay(LIBRARY[s]!, d).r * SWELL, (s: number, d: Vector3) => plainWay(LIBRARY[s]!, d).r, (s: number, d: Vector3) => way(LIBRARY[s]!, d), (s: number, d: Vector3) => way(LIBRARY[s]!, d)], found: number[][] = [[], [], [], []];
  for (let s = 0; s < SHAPES; s++) [2, 4, 12, 32].forEach((n, l) => {
    for (let t = 0; t < 20 * n * n; t += l === 3 ? 7 : 1) { const c = [0, 1, 2].map(k => { const d = ballCorner(3 * t + k, n), r = ways[l]!(s, d); return d.map(x => x * r); }) as [number[], number[], number[]];
      for (const w of [[1, 1, 1], [1, 1, 0]]) { const m = [0, 1, 2].map(i => c.reduce((a, p, k) => a + p[i]! * w[k]!, 0) / w.reduce((a, b) => a + b)), r = Math.hypot(...m), err = Math.abs(r - way(LIBRARY[s]!, unit(m))); found[l]!.push(err); } }
  });
  const at = (share: number) => found.map(x => x.sort((a, b) => a - b)[Math.floor(share * (x.length - 1))]!), said = at(.98); console.log('error of each level, shares of the width, 98 of 100 places and the worst:', said.map(x => x.toFixed(4)).join(' '), '|', at(1).map(x => x.toFixed(4)).join(' '));
  said.forEach((x, l) => { expect(x).toBeLessThanOrEqual(OFF[l]!); expect(x).toBeGreaterThan(OFF[l]! / 2); });
});
it('its mesh is closed and faces outward', () => {
  const m = cut(12), f = new Float32Array(m.words.buffer), n = pointsOf(12), sides = new Map<string, number>(); expect(m.words.length).toBe(SHAPES * n * POINT_WORDS); expect(Math.max(...m.index)).toBe(n - 1);
  for (let i = 0; i < m.index.length; i += 3) for (let k = 0; k < 3; k++) { const a = m.index[i + k]!, b = m.index[i + (k + 1) % 3]!, key = a < b ? `${a},${b}` : `${b},${a}`; sides.set(key, (sides.get(key) ?? 0) + (a < b ? 1 : -1)); } expect([...sides.values()].every(x => x === 0)).toBe(true);
  for (let i = 0; i < SHAPES * n; i++) expect(f[i * POINT_WORDS + 4]).toBeLessThanOrEqual(1);
});
it('small stones cover more ground than large ones, and all together what was asked', () => { const k = .1; expect(share(.25, k)).toBeGreaterThan(share(1, k)); let sum = 0; for (let d = 64; d > 1e-6; d /= 2) sum += share(d, k); expect(sum).toBeCloseTo(k, 5); expect(share(1, 0)).toBe(0); });
