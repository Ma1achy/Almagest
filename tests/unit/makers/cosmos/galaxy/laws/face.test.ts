import { describe, expect, it } from 'vitest';
import { QUANTITIES, fieldSlice, galaxyLawsAsk } from '../../../../../../src/makers/cosmos/galaxy/laws/fields';
import { gasPerCm3At } from '../../../../../../src/makers/cosmos/galaxy/laws/gas-at';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { galaxyAt } from '../../../../../../src/makers/cosmos/galaxy/laws/place';
import { MILKY_WAY_RECORD, USUAL_SPIRAL_RECORD } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { steps } from '../../../../../../src/universe/time/clock';

const way = openGalaxyLaws(MILKY_WAY_RECORD);
const at = (x: number, y: number, z: number, laws = way) => { const r = galaxyAt(laws, [x, y, z]); if (!r.ok) throw new Error(r.error.kind); return r.value; };
const myr = (n: number) => steps(n * 1e6 * 31557600);

describe('one answer for a place of a galaxy', () => {
  it('is finite and nowhere negative, and its parts add to its wholes', () => {
    for (const p of [[0, 0, 0], [8, 0, 0], [3, -4, 0.3], [0, 30, 10], [120, 0, 0]] as const) {
      const s = at(p[0], p[1], p[2]);
      for (const [name, q] of Object.entries(QUANTITIES)) {
        const v = q.of(s);
        expect(Number.isFinite(v), name).toBe(true);
        if (!name.includes('iron') && !name.includes('alpha')) expect(v, name).toBeGreaterThanOrEqual(0);
      }
      const g = s.gas;
      expect(g.totalMsunPc3).toBeCloseTo(g.molecularMsunPc3 + g.coldNeutralMsunPc3 + g.warmNeutralMsunPc3 + g.warmIonisedMsunPc3 + g.hotMsunPc3, 12);
      expect(s.dust.totalMsunPc3).toBeCloseTo(s.dust.verySmallMsunPc3 + s.dust.smallMsunPc3 + s.dust.largeMsunPc3, 12);
      const st = s.stars;
      expect(st.massMsunPc3).toBeCloseTo(st.under10Myr.massMsunPc3 + st.from10To100Myr.massMsunPc3 + st.from100MyrTo1Gyr.massMsunPc3 + st.over1Gyr.massMsunPc3, 12);
    }
  });
  it('has the Milky Way\'s neighbourhood within what is measured', () => {
    const s = at(8.2, 0, 0);
    // source: Bland-Hawthorn & Gerhard 2016: stars 0.04 Msun/pc^3, speed 220 to 240 km/s, field some 6 microgauss.
    expect(s.stars.massMsunPc3).toBeGreaterThan(0.015); expect(s.stars.massMsunPc3).toBeLessThan(0.1);
    expect(s.turning.circularSpeedKmS).toBeGreaterThan(195); expect(s.turning.circularSpeedKmS).toBeLessThan(260);
    expect(s.magneticField.totalMicroG).toBeGreaterThan(3); expect(s.magneticField.totalMicroG).toBeLessThan(10);
  });
  it('has fewer metals further out, by the measured slope', () => {
    const mean = (r: number) => Array.from({ length: 16 }, (_, i) => at(r * Math.cos(i * Math.PI / 8), r * Math.sin(i * Math.PI / 8), 0).elements.oxygenOh12).reduce((a, b) => a + b, 0) / 16;
    const slope = (mean(12) - mean(4)) / 8;
    expect(slope).toBeLessThan(-0.02); expect(slope).toBeGreaterThan(-0.08);
  });
  it('keeps the young in a thinner layer than the old, and no dust in the hot halo', () => {
    const low = at(5, 0, 0), high = at(5, 0, 0.5);
    expect(high.stars.under10Myr.massMsunPc3 / low.stars.under10Myr.massMsunPc3).toBeLessThan(0.1 * high.stars.over1Gyr.massMsunPc3 / low.stars.over1Gyr.massMsunPc3);
    const far = at(0, 60, 40);
    expect(far.dust.totalMsunPc3).toBeLessThan(1e-3 * far.gas.totalMsunPc3);
  });
  it('is the same in any order of asking and at a moment jumped to', () => {
    const later = myr(137), first = galaxyAt(way, [6, 2, 0], later);
    galaxyAt(way, [1, 1, 0]); galaxyAt(way, [6, 2, 0], myr(3));
    expect(galaxyAt(way, [6, 2, 0], later)).toEqual(first);
    expect(galaxyAt(openGalaxyLaws(MILKY_WAY_RECORD), [6, 2, 0], later)).toEqual(first);
  });
  it('says so when it is asked nonsense', () => {
    expect(galaxyAt(way, [Number.NaN, 0, 0])).toMatchObject({ ok: false, error: { kind: 'bad-coordinates' } });
  });
  it('gives the gas at a place as a plain number', () => {
    expect(gasPerCm3At(way, [8.2, 0, 0])).toEqual({ ok: true, value: at(8.2, 0, 0).gas.hydrogenCm3 });
    const value = at(8.2, 0, 0).gas.hydrogenCm3;
    expect(value).toBeGreaterThan(0.05); expect(value).toBeLessThan(5);
  });
});

describe('the fields and their verb', () => {
  const laws = openGalaxyLaws(USUAL_SPIRAL_RECORD);
  it('gives any quantity face on or edge on', () => {
    for (const view of ['face', 'edge'] as const) {
      const r = fieldSlice(laws, 'stars.mass', view, 9);
      if (!r.ok) throw new Error(r.error.kind);
      expect(r.value.values).toHaveLength(81);
      expect(r.value.values[40]).toBeGreaterThan(r.value.values[0]!);
    }
  });
  it('names what it does not know', () => {
    expect(fieldSlice(laws, 'nothing', 'face', 4)).toMatchObject({ ok: false, error: { kind: 'unknown-quantity' } });
    expect(fieldSlice(laws, 'field', 'face', 1)).toMatchObject({ ok: false, error: { kind: 'bad-parameter' } });
    expect(galaxyLawsAsk(['sing'])).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(galaxyLawsAsk(['at', 'none', '1', '2', '3'])).toMatchObject({ ok: false, error: { kind: 'not-found' } });
    expect(galaxyLawsAsk(['at', 'milky-way', '8', '0', '0'])).toMatchObject({ ok: true });
    expect(galaxyLawsAsk(['field', 'milky-way', 'field', 'edge', '4'])).toMatchObject({ ok: true, value: { cells: 4 } });
  });
});
