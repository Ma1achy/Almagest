import { valueOf } from '../../names/value';
import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../../src/core/physics/frames/rotation';
import type { Galaxy } from '../../../../src/universe/census/galaxy';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxyScale } from '../../../../src/makers/cosmos/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../../../../src/makers/cosmos/galaxy/types';
import { ensureParamDefaults, makeDefaultObs } from '../../../../src/engine/render/camera/defaults';
import { deadBeside } from '../../../../src/session/galaxy/star';
import { HOME, seenAt, Universe, type Host } from '../../../../src/session/universe';
import { openCatalogue } from '../../../../src/universe/catalogue/index';
import { commonIn, NONE, oldestStar, specIn } from '../../../../src/universe/common';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { nowIn, TODAY } from '../../../../src/universe/time/now';
import { between, dimming, keyOf, type Seen } from '../../../../src/universe/sky/index';
import type { Address } from '../../../../src/universe/interface';
import { fake, KEPT, record } from '../fake';

const cosmos = defaultCosmology();

const young = (began: number) => commonIn({ began });
it('ours is the very moment it was; younger ones are their age, and smaller', () => {
  expect(nowIn(NONE)).toBe(TODAY); expect(TODAY.eta).toBe(cosmos.etaNowMpc); expect(nowIn(young(13.8))).toBe(TODAY); let last = 1;
  for (let t = 13.6; t >= 1; t -= .6) { const how = young(t), n = nowIn(how); expect(Math.abs(cosmos.ageGyr(cosmos.redshiftAtEtaMpc(n.eta)) - how.began!)).toBeLessThan(.02); expect(n.a).toBeLessThan(last); expect(n.eta - cosmos.etaNowMpc).toBe(Math.round(n.eta - cosmos.etaNowMpc)); last = n.a; }
});
it('light and size are those of the true way: brightness as 1 / D_L^2 with the band\'s stretch, size as size over D_A', () => {
  const z = 3, a = .4, chi = 2000, s = { z, ballKpc: 2, discKpc: 5, light: new Float32Array(8).fill(10), dustPower: 1, radio: 1, xray: 1 } as unknown as Seen, x = seenAt(s, a), seenZ = a * (1 + z) - 1, dl = a * chi * (1 + seenZ);
  expect(x.z).toBeCloseTo(seenZ, 12); expect(x.light[4]! * dimming(chi, x.z) / (10 * dimming(1, 0))).toBeCloseTo((1 + seenZ) / dl ** 2, 9); expect(seenAt(s, 1)).toBe(s);
  // Beside one, where all shifts are nil, a disc of 5 kpc at a true Mpc covers 5 thousandths.
  expect(seenAt({ ...s, z: 1 / a - 1 }, a).z).toBeCloseTo(0, 12); expect(x.discKpc / 1000 / (1 / a)).toBeCloseTo(5 / 1000, 12);
});
it('no star is older than its universe, and the others are the same', () => {
  const how = young(3), s = { seed: 5, mass: 1, age: 9, metals: 0 }; expect(oldestStar(NONE)).toBe(Infinity); expect(specIn(s, how).age).toBeCloseTo(2.8, 12); expect(specIn({ ...s, age: 1 }, how)).toEqual({ ...s, age: 1 });
  const star = (n: number, age: number) => ({ seed: 1, at: [0, 0, 0] as [number, number, number], light: 1, age, metals: 0, in: [8, 1, 2, 3, n] as [number, number, number, number, number] }); let some = 0;
  for (let n = 0; n < 3000; n++) for (const age of [1, 9]) { const d = deadBeside(77, star(n, age), oldestStar(how)); if (d) { some++; expect(d.age).toBeLessThanOrEqual(oldestStar(how)); } expect(deadBeside(77, star(n, age))).toEqual(deadBeside(77, star(n, age), Infinity)); } expect(some).toBeGreaterThan(10);
});
describe('the galaxies', () => {
  it('are found and are younger, richer in gas and quicker to form stars', async () => {
    const sky = openCatalogue({ seed: 1 }), look = async (began: number) => { const eta = nowIn(young(began)).eta, at = sky.search({ eta, logStars: [9.5, 12], satellite: false, reach: 60 }, { cell: [0, 0, 0], offset: [0, 0, 0] }, 40), g = at.map(a => valueOf(sky.recordNow(a as Address, eta)).galaxy as Galaxy), mid = (f: (x: Galaxy) => number) => g.map(f).sort((x, y) => x - y)[g.length >> 1]!; return { n: g.length, gas: mid(x => (x.hi + x.h2) / x.stars), pace: mid(x => x.sfr / x.stars), oldest: Math.max(...g.map(x => x.age)), kinds: [...new Set(g.map(x => x.kind))] }; };
    const [now, then, first] = [await look(13.8), await look(4), await look(1.4)]; console.log('YOUNG', JSON.stringify([now, then, first]));
    for (const x of [now, then]) expect(x.n).toBeGreaterThan(20); expect(then.gas).toBeGreaterThan(1.5 * now.gas); expect(then.pace).toBeGreaterThan(2 * now.pace); expect(then.oldest).toBeLessThan(4); expect(first.oldest).toBeLessThan(1.4);
  }, 120000);
});
it('one flies the true way between them, which was shorter', async () => {
  const how = young(6), a = nowIn(how).a, params = ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams), obs = { ...makeDefaultObs(), redshiftZ: 0, began: 6, universeAt: keyOf(HOME) };
  const h = { params, obs, camera: { ...defaultCamera(640, 400), mode: 'fly', flyPos: [0, -12, 5], flyQuat: mat3ToQuat([-1, 0, 0, 0, -5 / 13, -12 / 13, 0, -12 / 13, 5 / 13]) }, qualityTier: 'desktop_96k', markDirty() {}, markModelDirty() {}, setCameraMode() {}, renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' } } as unknown as Host, u = new Universe(h, () => fake(), 1, 1, how);
  await u.open(keyOf(HOME)); expect(u.elsewhere()).toBe(false); for (let i = 0; i < 200 && !u.last.count; i++) { u.tick(.05); await new Promise(r => setTimeout(r, 5)); }
  h.camera.flyPos = [0, -400, 170]; const goal = KEPT[1]!, d = Math.hypot(...between(u.eye(), record(goal.at).place)) * a, from = Math.hypot(...between(u.stage.place, u.eye())), t = u.targets(9).find(x => x.key === keyOf(goal.at));
  // The eye stands as many true kpc from its galaxy as the camera says.
  expect(from * a * 1000 / (Math.hypot(400, 170) * galaxyScale(h.params))).toBeCloseTo(1, 3); if (t) expect(t.distance / d).toBeCloseTo(1, 6);
  obs.began = 5; expect(u.elsewhere()).toBe(true); u.close();
});
