// Young clusters keep their places when the disc's thickness or warp are changed: they go steadily up and down, and none jumps
// (makers/galaxy/physics/gas/flow/place-disc.ts). A scene that was not edited is drawn as ever.
import { expect, it } from 'vitest';
import { findScenario } from '../../../../../src/makers/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../../src/makers/galaxy/presets/procedural/index';
import { keepPlaces, placeContext, placeParams } from '../../../../../src/makers/galaxy/physics/gas/flow/place-disc';
import { RADIATIVE_SPLAT_3D_FLOATS as F, Word, metaArchetype } from '../../../../../src/generated/abi';
import { VolumeKind } from '../../../../../src/makers/galaxy/types';

const base = findScenario('spiral')!.params;
it.each([
  ['accepted look, as an ordinary galaxy opens', { generator: 'accepted' }],
  ['accepted look with the regions of its pictures', { generator: 'accepted', starGroups: 'pattern', regionMaker: 'showcase' }],
  ['measured laws', { generator: 'measured' }],
] as const)('moves young clusters steadily with thickness and warp (%s)', (_, laws) => {
const scene = (p: object) => { const d = generateProceduralSplats({ ...base, ...laws, ...p }), pc = 1000 * d.structureCtx.gas!.kpcPerUnit, w = new Uint32Array(d.splats.buffer, d.splats.byteOffset, d.splats.length);
  const packets = new Map<number, number[]>();
  for (let i = 0; i < d.count; i++) if (metaArchetype(w[i * F + Word.meta]!) === VolumeKind.CLUSTER) packets.set(w[i * F + Word.seed_id]!, [...d.splats.subarray(i * F, i * F + 3)]);
  return { ctx: d.structureCtx, pc, packets, clusters: new Map(d.structureCtx.hii!.clusters.map(c => [c.id, c])) }; };
/** Greatest move across the disc and in all, pc. */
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
    for (const m of [moves(centres(a), centres(b), a.pc), moves(a.packets, b.packets, a.pc)]) { expect(m.flat).toBeLessThan(.01); expect(m.all).toBeLessThan(120); }
  }
  // Every cloud goes with its clusters, and its list holds the clouds as they stand now.
  const thick = at({ thick: .2 }), own = [...thick.clusters.values()].filter(c => c.gather);
  // Only the maker of the accepted pictures' regions gathers no gas for its clouds.
  if ('regionMaker' in laws) expect(own).toHaveLength(0); else expect(own.length).toBeGreaterThan(10);
  for (const c of own) { expect(c.gathers!.length).toBeGreaterThan(0); const o = usual.clusters.get(c.id)!; c.centre.forEach((x, i) => expect(x - c.gather!.at[i]!).toBeCloseTo(o.centre[i]! - o.gather!.at[i]!, 9)); }
  const spread = (s: typeof usual) => Math.sqrt([...s.clusters.values()].reduce((t, c) => t + c.centre[2] ** 2, 0) / s.clusters.size);
  expect(spread(thick)).toBeGreaterThan(1.05 * spread(usual));
}, 200000);
