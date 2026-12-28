/** Stars of gas and dust: which one a star is follows from its record; shapes and rows against cloud/stars-look-3. */
import { describe, expect, it } from 'vitest';
import { GASSY, gassyOf, gassySystem, flattened, spinShare, turningOf, type GassyName } from '../../../../../../src/universe/systems/air/gassy';
import { gasReach } from '../../../../../../src/kinds/cosmos/star/gas/light';
import { gasRows, GasRows } from '../../../../../../src/kinds/cosmos/star/gas/star';
import { HYDROGEN, lineShare } from '../../../../../../src/core/physics/light/emission/lines';
import { makeSystem } from '../../../../../../src/universe/systems/make';

const bands = { channels: [.62, .54, .45].map(x => [[x, 1]]) as [number, number][][], z: 0 }, view = (v: readonly number[]) => [v[0]!, v[1]!, v[2]!] as [number, number, number], spec = (compact: string) => ({ seed: 1, mass: 1, age: 1, metals: 0, compact });
describe('stars of gas', () => {
  it('a turning star flattens: at 95 % its equator lies 1.45 times as far out as its poles, and none stays a ball', () => {
    const f = flattened(turningOf(.955)); expect(f.share).toBeCloseTo(.955, 3); expect(f.equator * f.level).toBeCloseTo(1 + .5 * .955 ** 2, 2); expect(flattened(1e-6).equator).toBeCloseTo(1, 4); expect(flattened(1e-6).pull).toBeCloseTo(1, 3);
  });
  it('kept stars make rows that hold, inside their reach', () => {
    for (const n of Object.keys(GASSY) as GassyName[]) {
      const b = gassySystem(spec(n)).bodies[0]!, s = { id: 'A', position: [0, 0, 0] as [number, number, number], radiusM: b.radius, temperatureK: b.temperature, gassy: { gas: b.gas!, seed: b.pattern!.seed, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], mass: b.mass, day: b.day, t: b.pattern!.t, since: 0n } }, r = gasRows(s, 0, view, bands, 0n);
      expect(r.every(Number.isFinite)).toBe(true); expect(r[GasRows.float('y', 't')]).toBeCloseTo(GASSY[n].t, 4); expect(gasReach(s, b.gas!)).toBeGreaterThanOrEqual(1); if (GASSY[n].spin > .5) expect(spinShare(b)).toBeCloseTo(GASSY[n].spin, 2);
    }
  });
  it('the Sun, a red dwarf and a supergiant stay as they were; an O star has a wind and a body too light to burn has clouds', () => {
    for (const s of [{ seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1 }, { seed: 15, mass: .2, age: .02, metals: 0, stars: 1 }, { seed: 5, mass: 1, light: 1500, age: 1, metals: 0, stars: 1 }, { seed: 21, mass: 1, light: 5e4, age: .02, metals: 0, stars: 1 }]) for (const b of makeSystem(s).bodies.filter(x => x.kind === 'star')) for (let k = 1; k < 40; k++) expect(gassyOf(b, k)).toBeNull();
    const o = makeSystem({ seed: 3, mass: 40, age: .002, metals: 0, stars: 1 }).bodies[0]!; expect(gassyOf(o, 1)?.kind).toBe('wind'); expect(gassyOf({ ...o, mass: .05 * 1.98847e30, temperature: 1400 }, 1)?.kind).toBe('brown');
  });
  it('the red line of hydrogen reaches the red band most, and a filter beside it not at all', () => { const v = lineShare(bands, HYDROGEN); expect(v[0]).toBeGreaterThan(2 * v[1]); expect(lineShare({ channels: [[[.65628, 1]], [[.7, 1]], [[.45, 1]]], widths: [.01, .01, .01], z: 0 }, HYDROGEN)).toEqual([expect.closeTo(1, 5), expect.closeTo(0, 9), expect.any(Number)]); });
});
