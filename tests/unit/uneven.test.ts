import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/makers/galaxy/procedural';
import { findScenario } from '../../src/makers/galaxy/presets';
import { unevenAt, UNEVEN_PHI, UNEVEN_R, UNEVEN_REACH, type UnevenTable } from '../../src/makers/galaxy/physics/gas/uneven';
import { buildGalaxyStructureContext, spiralArmAngleAtR } from '../../src/makers/galaxy/subsystems/galaxy-field';
import { withUneven } from '../../src/engine/volume/uneven-gpu';

const disc = (uneven: number | undefined, seed = 42, p = PRESETS.spiral) => buildGalaxyStructureContext({ ...p, seed, uneven });
/** m = 1 amplitude of a channel on the ring at r. */
const one = (t: UnevenTable, r: number, c = 1) => {
  const i = Math.round(r / UNEVEN_REACH * UNEVEN_R - .5); let x = 0, y = 0, s = 0;
  for (let j = 0; j < UNEVEN_PHI; j++) { const v = t.cells[4 * (i * UNEVEN_PHI + j) + c]!, f = 2 * Math.PI * (j + .5) / UNEVEN_PHI; x += v * Math.cos(f); y += v * Math.sin(f); s += v; }
  return 2 * Math.hypot(x, y) / s;
};

describe('uneven discs', () => {
  it('is the disc of before at 0 and where nothing is asked', () => {
    const none = disc(undefined), zero = disc(0);
    expect(none.uneven).toBeUndefined();
    expect(zero.uneven).toBeUndefined();
    expect(zero.arms).toEqual(none.arms);
    expect(zero.params.warpStrength).toBe(none.params.warpStrength);
    for (const r of [.5, 1, 2]) for (const f of [0, 1, 4]) expect(zero.gas!.tauFaceOn(r * 5, f)).toBe(none.gas!.tauFaceOn(r * 5, f));
  });
  it('leaves the measured Milky Way alone', () => {
    expect(buildGalaxyStructureContext({ ...findScenario('milky_way')!.params, uneven: 2 }).uneven).toBeUndefined();
  });
  it('moves gas and light round their rings and never off them', () => {
    const { cells } = disc(1).uneven!;
    for (let i = 0; i < UNEVEN_R; i += 7) for (const c of [0, 1, 3]) {
      let sum = 0, least = 1;
      for (let j = 0; j < UNEVEN_PHI; j++) { const v = cells[4 * (i * UNEVEN_PHI + j) + c]!; sum += v; least = Math.min(least, v); }
      expect(sum / UNEVEN_PHI).toBeCloseTo(1, 5);
      expect(least).toBeGreaterThan(0);
    }
  });
  it('is the same galaxy at every setting, only further from even', () => {
    const [a, b] = [disc(.5), disc(1)], pitch = (c: typeof a, k: number) => Math.log(c.arms[k]!.pitchMult / disc(0).arms[k]!.pitchMult);
    expect(pitch(b, 0)).toBeCloseTo(2 * pitch(a, 0), 6);
    expect(Math.abs(spiralArmAngleAtR(b, 0, 2) - spiralArmAngleAtR(disc(0), 0, 2))).toBeGreaterThan(0);
  });
  it('gives a population of lopsided discs like the measured one', () => {
    // Outer m = 1 of the older light, 1.5 to 2.5 scale lengths: a median near a tenth and a tenth of discs past a fifth (Rix & Zaritsky 1995).
    const amps = Array.from({ length: 24 }, (_, s) => one(disc(1, 100 + s, { ...PRESETS.spiral, arms: 0, armStrength: 0 }).uneven!, 1.35)).sort((a, b) => a - b);
    expect(amps[12]!).toBeGreaterThan(.03);
    expect(amps[12]!).toBeLessThan(.16);
    expect(amps[22]!).toBeGreaterThan(.1);
    expect(amps[23]!).toBeLessThan(.6);
  }, 60000);
  it('reads the table as it was written', () => {
    const t = disc(1).uneven!, i = 60, j = 100, r = (i + .5) / UNEVEN_R * UNEVEN_REACH, f = 2 * Math.PI * (j + .5) / UNEVEN_PHI, at = unevenAt(t, r * Math.cos(f), r * Math.sin(f));
    expect(at.gas).toBeCloseTo(t.cells[4 * (i * UNEVEN_PHI + j)]!, 4);
    expect(at.height).toBeCloseTo(t.cells[4 * (i * UNEVEN_PHI + j) + 2]!, 5);
  });
  it('adds one read to the star map, in a shader of its own', () => {
    const source = readFileSync(new URL('../../src/engine/volume/shaders/stellar-source.wgsl', import.meta.url), 'utf8');
    expect(source).not.toContain('un_at');
    expect(withUneven(source)).toContain('un_at(gid.z, p).y');
    expect(() => withUneven('')).toThrow();
  });
});
