import { expect, it } from 'vitest';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import { grains } from '../../../../../src/makers/land/planet-sites/air';
import { desertDust, hazeOver } from '../../../../../src/makers/land/planet-sites/living/haze';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

it('takes and sends light over a desert as its dust was measured to', () => {
  const at = (um: number) => desertDust(1).grains.reduce((sum, { depth, ...kind }) => {
    const here = grains({ ...kind, depth }, um), even = grains({ ...kind, depth }, .55).extinction;
    return { all: sum.all + depth * here.extinction / even, sent: sum.sent + depth * here.scatter / even };
  }, { all: 0, sent: 0 });
  // source: Hess et al. 1998, table 4, the depth; Dubovik et al. 2002, table 1, Solar Village: .92 and .96 +- .02 sent on at .44 and .67 um, .65 to .69 of it forward in the mean
  expect(at(.55).all).toBeCloseTo(.286, 6);
  for (const [um, sent] of [[.44, .92], [.67, .96]] as const) expect(Math.abs(at(um).sent / at(um).all - sent), `${um} um`).toBeLessThan(.03);
  expect(Math.log(at(.44).all / at(.87).all) / Math.log(.87 / .44), 'how much faster blue goes').toBeGreaterThan(.1);
  expect(Math.log(at(.44).all / at(.87).all) / Math.log(.87 / .44)).toBeLessThan(.9);
});

it('lies over dry ground alone, in the place of the haze of green land', () => {
  const profile = (dry?: number) => skyProfile(WORLDS.wet, airMaterial(WORLDS.wet)!, { radiusM: 6.371e6, radiusRad: .0047, fluxWm2Um: [1, 1, 1, 1], albedo: [.1, .1, .1, .1], oxygenCdM2: 0, inland: 1, ...dry !== undefined && { dry } });
  const kinds = (dry?: number) => new Uint32Array(profile(dry).buffer)[3]!;
  expect(profile(0)).toEqual(profile());
  expect(kinds(1)).toBe(kinds(0) + 1);
  expect(kinds(.5)).toBe(kinds(0) + 1);
  expect(hazeOver(.1, 1, 1)).toEqual([]);
  expect(desertDust(0).grains).toEqual([]);
  expect(desertDust(1).at(7000)).toBe(0);
});
