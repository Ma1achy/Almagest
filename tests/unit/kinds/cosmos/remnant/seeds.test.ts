import { describe, expect, it } from 'vitest';
import { generateProceduralSplats } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { parsecCm } from '../../../../../src/core/physics/constants';
import { balmerHalpha, blastRadius, blastSpeed, HA_PER_HB, opticalUntil, OPTICAL_KMS, shellLight, shellRadius, shellTime, shockHbeta } from '../../../../../src/core/physics/dynamics/remnant';
import { ShellKind } from '../../../../../src/makers/cosmos/galaxy/physics/remnant/population';

const median = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)]!;

describe('laws of remnants', () => {
  it('forms shells as in Kim & Ostriker, and slows to the optical limit at the ages in the notes', () => {
    for (const [n, t, R, until] of [[0.1, 156, 59, 280], [1, 44, 23, 120], [10, 12, 9, 52]] as const) {
      expect(shellTime(n) / t).toBeCloseTo(1, 1); expect(shellRadius(n) / R).toBeCloseTo(1, 1);
      expect(blastRadius(shellTime(n), n) / shellRadius(n)).toBeCloseTo(1, 0.8);
      expect(opticalUntil(n) / until).toBeGreaterThan(0.75); expect(opticalUntil(n) / until).toBeLessThan(1.25);
      expect(blastSpeed(opticalUntil(n), n)).toBeCloseTo(OPTICAL_KMS, 0);
    }
  });
  it('gives SN 1006 its size: 9-10 pc after 1000 yr in 0.05 per cm^3', () => {
    expect(blastRadius(1, 0.05)).toBeGreaterThan(8.5); expect(blastRadius(1, 0.05)).toBeLessThan(10);
  });
  it('follows the shock laws: a whole cooled shell in n = 1 gives a few 1e36 erg/s of H-alpha', () => {
    const l = shellLight(23, 150, 1, 1), area = 4 * Math.PI * (23 * parsecCm) ** 2;
    expect(l.ha).toBeCloseTo(HA_PER_HB * shockHbeta(150, 1) * area, -30);
    expect(l.ha).toBeGreaterThan(1e36); expect(l.ha).toBeLessThan(6e36);
    expect(shellLight(23, 150, 1, 0.3).ha / l.ha).toBeCloseTo(0.3, 9);
    expect(balmerHalpha(2000, 1)).toBeLessThan(0.2 * HA_PER_HB * shockHbeta(200, 100));
  });
});

describe('remnants of a Milky Way scene', () => {
  const ctx = generateProceduralSplats(findScenario('milky_way')!.params, { obRootDonorSceneRevision: 'remnants' }).structureCtx;
  const pop = ctx.remnants!, of = (k: number) => pop.shells.filter(s => s.kind === k);
  it('has the counts the rules give', () => {
    expect(pop.ccRate).toBeGreaterThan(1.3); expect(pop.ccRate).toBeLessThan(2.1);
    expect(pop.iaRate / pop.ccRate).toBeCloseTo(0.2, 6);
    expect(pop.optical).toBeGreaterThan(220); expect(pop.optical).toBeLessThan(750);
    expect(pop.windBubbles).toBeGreaterThan(280); expect(pop.windBubbles).toBeLessThan(550);
    expect(of(ShellKind.THREADS).length / 2).toBeLessThan(50);
  });
  it('has the sizes and brightness of the surveys, roughly', () => {
    const old = of(ShellKind.OLD), d = median(old.map(s => 2 * s.radiusPc));
    expect(d).toBeGreaterThan(35); expect(d).toBeLessThan(80);
    expect(median(old.map(s => Math.log10(s.ha)))).toBeGreaterThan(34.5); expect(Math.max(...old.map(s => Math.log10(s.ha)))).toBeLessThan(37.3);
    for (const s of pop.shells) { expect(s.radiusPc).toBeGreaterThan(0.04); expect(s.radiusPc).toBeLessThan(150); expect(s.ha).toBeGreaterThanOrEqual(0); }
  });
  it('takes the light of its wind shells from the diffuse gas, once', () => {
    const wind = pop.shells.filter(s => s.id[0] === 'w').reduce((a, s) => a + s.ha, 0) / 1.37e-12;
    expect(pop.photons / wind).toBeCloseTo(1, 9); expect(wind).toBeGreaterThan(0);
    const without = generateProceduralSplats({ ...findScenario('milky_way')!.params, smallNebulae: false }, { obRootDonorSceneRevision: 'remnants' }).structureCtx;
    expect(without.remnants).toBeUndefined();
    expect((without.hii!.diffuseQ - ctx.hii!.diffuseQ) / wind).toBeCloseTo(1, 6);
    expect(wind / without.hii!.diffuseQ).toBeLessThan(0.05);
  });
  it('is the same every time, with no two alike', () => {
    const again = generateProceduralSplats(findScenario('milky_way')!.params, { obRootDonorSceneRevision: 'remnants' }).structureCtx.remnants!;
    expect(again).toEqual(pop);
    expect(new Set(pop.shells.map(s => s.id)).size).toBe(pop.shells.length);
    expect(new Set(of(ShellKind.OLD).map(s => s.radiusPc)).size).toBe(of(ShellKind.OLD).length);
  });
});
