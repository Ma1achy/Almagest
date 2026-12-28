import { describe, expect, it } from 'vitest';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { AS_IT_LIES } from '../../../../../src/engine/simulate/matter/surface/solid';
import { BAND_HZ } from '../../../../../src/makers/shared/sound/wave/bands';
import { faceOf, letThrough, mirrored, overGround, reflection, sharesOf, surfaceOf, swallowedFromAllSides, thrownBack } from '../../../../../src/engine/sound/room/surface';
import { medium, solid } from '../../../engine/sound/ask';

const air = medium('earth-air')!, face = (name: string, wet = 0) => surfaceOf(solid(name, { ...AS_IT_LIES, wet })), swallowed = (name: string, wet = 0) => BAND_HZ.slice(1, 7).map(f => swallowedFromAllSides(air, face(name, wet), f));

describe('surfaces, all from the one material system', () => {
  // source: PRIOR: shares swallowed at 125 Hz to 4 kHz, from memory of building-acoustics tables (Kuttruff, Room Acoustics; Long, Architectural Acoustics) ; wide, since tables differ by as much.
  it.each([
    ['basalt', [0, 0, 0, 0, 0, 0], [0.05, 0.05, 0.06, 0.08, 0.1, 0.12]], ['concrete', [0, 0, 0, 0, 0, 0.005], [0.03, 0.04, 0.05, 0.06, 0.08, 0.1]], ['brick', [0, 0, 0, 0, 0.01, 0.01], [0.04, 0.05, 0.06, 0.08, 0.1, 0.12]],
    ['worn steel', [0, 0, 0, 0, 0, 0], [0.02, 0.02, 0.02, 0.02, 0.03, 0.04]],
  ] as const)('%s swallows what tables say', (name, low, high) => { swallowed(name).forEach((share, i) => { expect(share, `${BAND_HZ[i + 1]} Hz`).toBeGreaterThanOrEqual(low[i]!); expect(share, `${BAND_HZ[i + 1]} Hz`).toBeLessThanOrEqual(high[i]!); }); });
  // source: PRIOR: the same tables give soft ground in thin layers, so they bound a deep one from below only.
  it('deep snow and soil swallow at least what thin layers do, more the higher, snow the more', () => {
    const snow = swallowed('snow'), soil = swallowed('soil'), least = { snow: [0.1, 0.3, 0.6, 0.8, 0.9, 0.9], soil: [0.03, 0.1, 0.15, 0.25, 0.4, 0.5] };
    snow.forEach((share, i) => { expect(share).toBeGreaterThan(least.snow[i]!); expect(soil[i]).toBeGreaterThan(least.soil[i]!); expect(share).toBeGreaterThan(soil[i]!); });
    for (const all of [snow, soil]) all.slice(1, 4).forEach((share, i) => { expect(share).toBeGreaterThan(all[i]!); });
  });
  it('water throws back almost all, from both sides', () => { const water = medium('water')!; expect(thrownBack(air, faceOf(water), 500, 1)).toBeGreaterThan(0.998); expect(thrownBack(water, faceOf(air), 500, 1)).toBeGreaterThan(0.998); });
  it('snow and soil swallow less when their pores are full', () => { for (const name of ['snow', 'soil']) expect(swallowed(name, 0.9)[3]).toBeLessThan(0.8 * swallowed(name)[3]!); });
  it('the four shares add up to one, for every material, pitch and slant', () => {
    for (const name of Object.keys(KINDS)) for (const f of BAND_HZ) for (const cos of [0.02, 0.3, 1]) {
      const s = sharesOf(air, face(name), f, cos, 0.05), all = [s.mirrored, s.scattered, s.through, s.swallowed];
      expect(all.every(x => x >= -1e-12 && x <= 1), `${name} ${f} ${cos}`).toBe(true); expect(all.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
      const q = overGround(air, face(name), f, 40, cos); expect(q.re ** 2 + q.im ** 2).toBeLessThan(1 + 1e-9);
    }
  });
  it('rough faces scatter short waves and mirror long ones', () => { const scree = face('scree'); expect(mirrored(scree, 5, 1)).toBeGreaterThan(0.9); expect(mirrored(scree, 0.04, 1)).toBeLessThan(0.3); });
  it('a porous face by hand: sigma 2e5 at 1 kHz square on', () => {
    // source: Delany and Bazley 1970 by hand: X = 0.00602, Z = 3.70 - 3.69 i, so |r|^2 = 0.585.
    const r = reflection(air, { ...face('soil'), flowResistivityPaSM2: 2e5 }, 1000, 1); expect(r.re ** 2 + r.im ** 2).toBeCloseTo(0.585, 1);
  });
  it('a wall by its mass: 6 dB for twice the mass or the pitch', () => { const wood = face('planks'), t = (m: number, f: number) => letThrough(air, air, wood, m, f, 1); expect(t(0.1, 500) / t(0.2, 500)).toBeCloseTo(4, 1); expect(t(0.1, 500) / t(0.1, 1000)).toBeCloseTo(4, 1); expect(-10 * Math.log10(t(0.1, 500))).toBeCloseTo(20 * Math.log10(Math.PI * 500 * 45 / 413), 0); });
});
