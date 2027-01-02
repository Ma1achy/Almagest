import { expect, it } from 'vitest';
import { makeGalaxyPopulation } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { sceneDust, sceneField } from '../../../../../src/makers/cosmos/galaxy/physics/gas/birthplace';
import { HII_MIN_Q } from '../../../../../src/makers/cosmos/galaxy/scene/regions/hii-clusters';

const made = (id: string) => makeGalaxyPopulation(findScenario(id)!.params);

it('draws the regions of the 23 December showcase', () => {
  const ctx = made('milky_way').structureCtx, h = ctx.hii!;
  expect(h.clusters).toHaveLength(299);
  expect(Math.abs(h.q / 1.981e53 - 1)).toBeLessThan(.01);
  expect(Math.abs(h.massShare / .654 - 1)).toBeLessThan(.02);
  for (const c of h.clusters) {
    expect(c.q).toBeGreaterThanOrEqual(HII_MIN_Q);
    expect(c.gather ?? c.gathers).toBeUndefined();
    expect(c.lines!.edge).toBe(-1);
  }
  const by = new Map(h.clusters.map(c => [c.id, c]));
  // source: Milky Way seed 1719, cluster 425.0.5 had this key before its front joined 425.0.0.
  expect(by.has('425.0.5')).toBe(false);
  expect(by.get('425.0.0')!.others.map(o => o.key)).toContain(1724174405);
  expect(by.has('435.0.8')).toBe(true);
  for (const [id, q, age] of [['778.0.0', 1.81e52, 3.34], ['104.0.0', 1.75e52, 1.34], ['43.0.0', 9.97e51, 1.6]] as const) {
    expect(Math.abs(by.get(id)!.q / q - 1)).toBeLessThan(.05); expect(by.get(id)!.ageMyr).toBeCloseTo(age, 1);
  }
  // source: the places of 23 December seen in the mirror, y turned round, since f6e77e50e gives the Milky Way the hand that the Sun's sky has
  for (const [id, x, y, z] of [['754.0.0', .8646, -.0239, -.0035], ['754.0.5', .8827, -.0296, -.0226]] as const) by.get(id)!.centre.forEach((v, i) => expect(v).toBeCloseTo([x, y, z][i]!, 4));
});

it('reads the dust pattern above the galaxy\'s plane, wherever the layer lies', () => {
  const ctx = made('milky_way').structureCtx, dust = sceneDust(ctx), f = sceneField(dust), lifted = sceneField({ ...dust, plane: () => .03 });
  for (const p of [[.5, .3, .01], [1.2, -.4, -.02]] as [number, number, number][]) expect(lifted(p, .002)).toBe(f(p, .002));
});

it('leaves the discs of a merger whole', () => {
  const g = made('antennae_merger').galaxies!;
  expect(g).toHaveLength(2);
  for (const one of g) { expect(one.carried).toBeUndefined(); expect(one.place.tidal).toBe(true); }
});
