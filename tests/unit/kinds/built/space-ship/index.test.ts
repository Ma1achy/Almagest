import { present } from '../../../names/present';
import { valueOf } from '../../../names/value';
import { describe, expect, it } from 'vitest';
import { STUFF_INDEX } from '../../../../../src/makers/built/craft/stuff';
import { onSite } from '../../../../../src/engine/run/things/scene';
import { SECOND } from '../../../../../src/universe/time/clock';
import { HOME, MESHES, build, plan } from '../../../../../src/kinds/built/space-ship/form';
import { marsSpin, shipItem, shipOf, spaceShip } from '../../../../../src/kinds/built/space-ship/world';
import { work } from '../../../../../src/kinds/built/space-ship/work';
import { area, held, sizes } from '../../../makers/built/craft/measure';

const place = onSite(0, [0, 0, 0], 0).place, near = (a: number, b: number, share: number) => expect(Math.abs(a / b - 1), `${a} for ${b}`).toBeLessThan(share);
describe('a space ship', () => {
  it('is worked out as its makers did (their table, row mars-spin)', () => {
    const w = valueOf(work(marsSpin())); near(w.startKg, 2.862e5, 1e-3); near(w.pushN, 2.174e5, 1e-3); near(w.jetW, 9.676e8, 1e-3); near(w.coolerM2, 23.56, 1e-3); near(w.ratio, 1.794, 1e-3); near(w.armM, 21.09, 1e-3);
    const f = MESHES.flatMap(m => [...new Float32Array(build(marsSpin(), m, 0).words.buffer)]), span = (k: number) => { let a = Infinity, b = -Infinity; for (let i = k; i < f.length; i += 6) { a = Math.min(a, f[i]!); b = Math.max(b, f[i]!); } return b - a; };
    near(span(2), 46.4, 2e-3); near(span(1), 39.9, 2e-3);
  });
  it('carries its fuel, sheds its heat and stays in the shadow of its shield', () => {
    for (const s of [marsSpin(), ...Array.from({ length: 12 }, (_, i) => shipOf(i + 1))]) {
      const p = plan(s), { w } = p; near(s.speed, 8900 * Math.log(w.startKg / w.emptyKg), 1e-6);
      expect(p.tanks * Math.PI * p.rTank ** 2 * p.tankLong).toBeGreaterThan(w.fuelM3);
      const a = area(build(s, 'drive', .003), STUFF_INDEX.hot) / 2 / w.coolerM2; expect(a).toBeGreaterThan(.9); expect(a).toBeLessThan(1.02);
      expect(w.armM * (2 * Math.PI / w.turnS) ** 2).toBeCloseTo(s.gravity, 6);
    }
  });
  it('keeps every mesh inside the balls of its groups, at every level', () => { for (const s of [marsSpin(), shipOf(1), shipOf(5)]) held(spaceShip, present(shipItem(0, place, s)), MESHES, .55); });
  it('fits the store at its finest, and gets lighter with distance', () => { sizes(spaceShip, marsSpin(), MESHES); });
  it('turns its cabins by the clock, and nothing else', () => {
    const at = (t: bigint) => (spaceShip.time!(marsSpin(), t) as { way: number }).way; expect(at(0n)).toBe(0); expect(at(SECOND * 15n / 4n)).toBeCloseTo(Math.PI / 2, 9); expect(Math.sin(at(SECOND * 15n))).toBeCloseTo(0, 9);
    const item = present(shipItem(0, place, marsSpin())), all = item.pieces!; for (const [i, g] of item.groups!.entries()) { const first = item.groups!.slice(0, i).reduce((a, x) => a + x.count, 0), turning = all.slice(first, first + g.count).map(p => !!p.turns); expect(turning.every(t => t === (g.mesh === HOME || !g.mesh && i === 1))).toBe(true); }
  });
});
