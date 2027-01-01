import { expect, it } from 'vitest';
import { sub } from '../../../../../src/core/math/vec';
import { youngDisc } from '../../../../../src/engine/simulate/worlds/scene';
import { places as placesOf } from '../../../../../src/universe/systems/orbits/orbit';
import { AU } from '../../../../../src/universe/systems/record';
import { fromHalf } from '../../../../../src/core/memory/f16';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../../src/core/result';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldLevel } from '../../../../../src/engine/render/level/world';
import { waves } from '../../../../../src/kinds/cosmos/birth-disc/bands';
import { laidOf, type Dust } from '../../../../../src/kinds/cosmos/birth-disc/volume/dust';
import { DENSITY_SCALE, gridSteps, wholeOf, type DiscGrid } from '../../../../../src/kinds/cosmos/birth-disc/volume/grid';
import { solvedFlow } from '../../../../../src/kinds/cosmos/birth-disc/volume/flows';
import { birthOf, birthParameter, type Birth } from '../../../../../src/makers/cosmos/discs/planet-forming-disc';
import type { DiscSpace } from '../../../../../src/kinds/cosmos/birth-disc/volume/part';
import { discRows } from '../../../../../src/kinds/cosmos/birth-disc/volume/rows';
import { discWorld } from '../../../../../src/kinds/cosmos/birth-disc/volume/world';
import { placed } from '../../../../../src/session/star-systems/scene';
import { PLACES } from '../../../../../src/ui/place/index';
import { BELTS } from '../../../../../src/universe/systems/discs/belts';
import { FIELDS } from '../../../../../src/universe/systems/discs/field';
import { GROWN, youngSystem } from '../../../../../src/universe/systems/stars/young';
import { valueOf } from '../../../names/value';

const frame = childFrame(universeFrame(), { id: 'named', kind: 'system', unitPc: PC_PER_KM / 1000 }), places = PLACES.filter(({ id, system }) => id.startsWith('disc-') && system?.birth);
const data = new Float32Array(4);

async function standsAt(birth: string) {
  const asked: string[] = [], world = discWorld({ wake() {} } as never, { grid: async (dust: Dust) => { asked.push('grid'); return succeeded({ shape: laidOf(dust).cells.shape, sand: false, data }); }, light: async () => { asked.push('light'); return succeeded({ shape: [1, 1, 1] as [number, number, number], data }); } });
  const scene = placed(youngSystem({ seed: 1, mass: 1, age: .001, metals: 0, birth }), frame, 0n, null), parent = { address: 'g>s', materialize: () => ({ scene }) }, eye = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 1e13] }, focalPx: 500 };
  let discs: DiscSpace['birthDiscs'];
  for (let i = 0; i < 2; i++) {
    world.begin?.({} as never);
    const level = world.levels({ request: { pictureBands: visibleBands } } as never)['birth-disc/volume'] as WorldLevel<never>, out = new FlatScene();
    for (const cell of level.here(parent as never, eye as never)) level.flat(cell, eye as never, out, 1, 0);
    discs = (out.spaces.find(space => space.frame.id === frame.id) as DiscSpace | undefined)?.birthDiscs;
    await new Promise(done => setTimeout(done, 5));
  }
  return { asked, discs: discs ?? [], waits: world.late ?? [] };
}

it('stands in the picture at every place that is led to for its disc, and sends light on twice only where the dust is thick', async () => {
  expect(places.length).toBeGreaterThan(20);
  for (const { id, system } of places) {
    const { asked, discs } = await standsAt(system!.birth!);
    expect(discs, id).toHaveLength(1);
    expect(asked, id).toEqual(Object.hasOwn(BELTS, system!.birth!) ? ['grid'] : ['grid', 'light']);
  }
});

const grids = new Map<Dust, Promise<DiscGrid>>(), gridOf = (dust: Dust) => { const grid = grids.get(dust) ?? wholeOf(gridSteps(dust)).then(valueOf); grids.set(dust, grid); return grid; };
const depthAt = async (dust: Dust, au: number, which: 0 | 1) => {
  const { r0, rmax } = laidOf(dust), grid = await gridOf(dust), halves = new Uint16Array(grid.data.buffer), [radii, rows, round] = grid.shape, ring = Math.floor(Math.log(au / r0) / Math.log(rmax / r0) * radii);
  let sum = 0;
  for (let j = 0; j < rows; j++) {
    // source: src/kinds/cosmos/birth-disc/rust/src/noise.rs lat_of
    const u = (2 * j + 1) / rows - 1, lat = Math.PI / 2 * u * (.42 + .58 * u * u), wide = Math.PI / 2 * (.42 + 3 * .58 * u * u) * 2 / rows;
    if (Math.abs(lat) < .6) for (let k = 0; k < round; k++) sum += fromHalf(halves[4 * ((j * radii + ring) * round + k) + which]!) / DENSITY_SCALE * au * wide / round;
  }
  return sum;
};
it('lays as much dust across a belt and across a disc under falling gas as their records say', async () => {
  const ring = BELTS['off-centre'];
  // source: belts.py, `tau` is the depth across the middle of a belt; this one lies off its star, so a ring about the star crosses it
  expect(await depthAt(BELTS.needle, 105, 0) / BELTS.needle.belts[0][7]!).toBeGreaterThan(.9);
  expect(await depthAt(ring, 135, 0) / ring.belts[0][7]!).toBeLessThan(1);
  // source: field.py, large grains of SIG_L (R / RC)^-GAM in g/cm2
  const { p } = FIELDS['class-1'], at = 15;
  expect(await depthAt(FIELDS['class-1'], at, 1) / (p[1]! * (at / p[2]!) ** -p[3]!)).toBeCloseTo(1, 1);
});

it('carries the gaps and the wakes that the gas about its planets was solved for', async () => {
  const disc = birthOf('giants'), { planets } = valueOf(await solvedFlow('giants')), plain = { ...disc, flow: undefined }, rmap = birthParameter(disc, 'rmap'), heaviest = [...planets].sort((a, b) => b[1] - a[1])[0]!;
  const left = async (au: number) => await depthAt(disc, au, 1) / await depthAt(plain, au, 1);
  expect(await left(heaviest[0] * rmap)).toBeLessThan(.3 * await left(1.6 * heaviest[0] * rmap));
  expect(birthOf('giants').flow && laidOf(disc).cells.shape[2]).toBeGreaterThan(laidOf(plain).cells.shape[2]);
});

it('tells the march of grains that send on as much of the light of a belt as belts.py says', () => {
  const um = waves(visibleBands), grid = { shape: [1, 1, 1] as [number, number, number], sand: false, data, block: { key: 'none', revision: 1, data } }, { data: rows } = discRows({ birth: BELTS.needle, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], centre: [0, 0, 0], bands: visibleBands, grid });
  for (let c = 0; c < um.length; c++) expect(rows[4 * (5 + c) + 1]! + rows[4 * (8 + c)]!).toBeCloseTo(.45, 6);
});

it('has the planets and the companion that the gas of a named disc was solved about, as bodies of its system', async () => {
  for (const [kind, grown] of Object.entries(GROWN)) {
    const disc = youngDisc(kind as 'main') as Birth, { planets } = valueOf(await solvedFlow(disc.flow!)), rmap = birthParameter(disc, 'rmap'), system = youngSystem({ seed: 1, mass: 1, age: .001, metals: 0, birth: kind });
    expect(grown.map(([au, share, at]) => [au / rmap, share, at].map(x => +x.toFixed(3)))).toEqual(planets.map(p => p.map(x => +x.toFixed(3))));
    expect(system.bodies.length).toBe(1 + planets.length);
    const found = placesOf(system, 0n), star = found.get('A')!, [au, , at] = grown[0]!, [x, y] = sub(found.get(system.bodies[1]!.id)!, star);
    expect(Math.hypot(x, y) / AU).toBeCloseTo(au, 6);
    expect(Math.cos(Math.atan2(y, x) - at)).toBeCloseTo(1, 6);
  }
});
