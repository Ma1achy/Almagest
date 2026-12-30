import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { makeGalaxyPopulation } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { keepPlaces, placeContext, placeParams } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/place-disc';

const base = findScenario('spiral')!.params;
it.each([
  ['accepted look, as an ordinary galaxy opens', { generator: 'accepted' }],
  ['accepted look with the regions of its pictures', { generator: 'accepted', starGroups: 'pattern', regionMaker: 'showcase' }],
  ['measured laws', { generator: 'measured' }],
] as const)('moves young clusters steadily with thickness and warp (%s)', (_, laws) => {
  const scene = (p: object) => { const d = makeGalaxyPopulation({ ...base, ...laws, ...p }),
    pc = 1000 * d.structureCtx.gas!.kpcPerUnit;
  expect(d.foreground).toBeUndefined();
  return { ctx: d.structureCtx, pc, clusters: new Map(d.structureCtx.hii!.clusters.map(c => [c.id, c])) }; };
const moves = (a: Map<unknown, number[]>, b: Map<unknown, number[]>, pc: number) => {
  expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
  let flat = 0, all = 0;
  for (const [k, p] of a) { const q = b.get(k)!; flat = Math.max(flat, pc * Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!)); all = Math.max(all, pc * Math.hypot(...p.map((x, i) => x - q[i]!))); }
  return { flat, all };
};
const centres = (s: ReturnType<typeof scene>) => new Map([...s.clusters].map(([k, c]) => [k, [...c.centre]]));

  const home = { ...base }; expect(placeParams(home)).toBeNull(); keepPlaces(home); expect(placeParams(home)).toBeNull();
  const at = (p: object) => scene({ ...home, ...p }), usual = scene({});
  expect(placeContext(usual.ctx)).toBe(usual.ctx);
  for (const [a, b] of [[usual, at({ thick: .101 })], [at({ thick: .2 }), at({ thick: .21 })], [at({ warpStrength: .3 }), at({ warpStrength: .31 })]] as const) {
    for (const m of [moves(centres(a), centres(b), a.pc)]) { expect(m.flat).toBeLessThan(.01); expect(m.all).toBeLessThan(120); }
  }
  const thick = at({ thick: .2 }), own = [...thick.clusters.values()].filter(c => c.gather);
  if ('regionMaker' in laws) expect(own).toHaveLength(0); else expect(own.length).toBeGreaterThan(10);
  for (const c of own) {
    expect(c.gathers!.length).toBeGreaterThan(0);
    const o = usual.clusters.get(c.id)!;
    c.centre.forEach((x, i) => expect(x - c.gather!.at[i]!).toBeCloseTo(o.centre[i]! - o.gather!.at[i]!, 9));
  }
  const spread = (s: typeof usual) => Math.sqrt([...s.clusters.values()].reduce((t, c) => t + c.centre[2] ** 2, 0) / s.clusters.size);
  expect(spread(thick)).toBeGreaterThan(1.05 * spread(usual));
});
