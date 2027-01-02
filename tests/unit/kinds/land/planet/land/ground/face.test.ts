import { pageLand, addressedLand, addressedMaker } from '../../../../../../../src/kinds/land/planet/land/page/addressed';
import { groundFootprint } from '../../../../../../../src/kinds/land/planet/land/ground/footprint';
import { expect, it, vi } from 'vitest';
import { samplePatch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { makePage } from '../../../../../../../src/kinds/land/planet/land/page';
import { groundHeight, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { CELLS, STORE, direction, finestLevel, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { succeeded } from '../../../../../../../src/core/result';
import plug from '../../../../../../../src/kinds/land/planet/plug';
import { EARTH } from '../../../../../../../src/makers/land/terrain/history/world';
import { makeGroundTile } from '../../../../../../../src/names/place/ground-tile';
import { HOME } from '../../../../../../../src/universe/address/home';
import type { Face, Spot, Take } from '../../../../../../../src/universe/address/faces';
import type { Ground } from '../../../../../../../src/kinds/land/planet/land/ground/gives';
import { standIns } from '../../../../../names/stand-in';

const address = '10/273/448/247/0>8/12/3/0/17>A1';
const radiusM = 1737e3;
const surface = { radiusM, land: { seed: 72, oldestGyr: 3.8, gravity: 1.6, made: 'moon' }, weathering: EARTH };
const ground = { face: 0, level: 2, i: 1, j: 1 };
const tile = makeGroundTile({ galaxy: HOME, body: 'A1', ground,
  star: { seed: 101, at: [0, 0, 0], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] } }, [{ x: 65, y: 65, deltaM: 5 }]);
const spot: Spot = { direction: [1, 0, 0], cellM: texelM(radiusM, 2) };

function faces(withRecipe: boolean): Take {
  return standIns({
    crust: { surface: withRecipe ? surface : undefined, at: () => succeeded({ heatWm2: 0.05 }) },
    climate: { at: () => succeeded({ annualRainMYr: 0.9, seaLevelKelvin: 288, warmestMonthKelvin: 295, coldestMonthKelvin: 281,
      windMS: [0, 1, 0], windSpeedMS: 1, soilWetness: 0.5 }) },
    waters: { at: () => succeeded({ surfacePresent: true, depthM: 1 }) },
    changes: { tile: (face: number, level: number, i: number, j: number) =>
      face === 0 && level === 2 && i === 1 && j === 1 ? { ...tile, since: '10' } : undefined },
    minerals: { at: () => succeeded({ rockId: 'basalt', minerals: { magnetite: 1 }, formation: { crustAgeGyr: 2 }, matter: { coatShare: 0.1 } }) },
  });
}

it('opens the body recipe for the requested date and applies a corner edit to contact and ground together', async () => {
  const face = await plug.gives.ground.open(faces(true));
  const at = async (moment: bigint) => {
    const reply = await face.of({ address: address + '>ground 0/2/1/1', moment });
    if (!reply.ok) throw new Error(reply.error.kind);
    const sample = reply.value.at(spot);
    if (!sample.ok) throw new Error(sample.error.kind);
    const h = reply.value.contactGround.relief.heights(0, 2, 128, 128, 1);
    expect(sample.value.reliefM).toBe(h[0]);
    expect(reply.value.reliefAt(spot)).toEqual(succeeded(h[0]));
    expect(reply.value.heatAt(spot)).toEqual(succeeded(0.05));
    const recipe = structuredClone(reply.value.land!);
    const page = makePage(world(recipe, radiusM), 0, 2, 1, 1);
    expect(page.midM + page.height[2 * (65 * STORE + 65)]!).toBeCloseTo(h[0]!, 2);
    expect(sample.value.looseM).toBeGreaterThanOrEqual(0);
    expect(Math.hypot(...sample.value.normal)).toBeCloseTo(1, 10);
    expect(reply.value.thingGround.scene.time).toBe(moment);
    expect(reply.value.at({ ...spot, cellM: 0 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
    return h[0]!;
  };
  expect(await at(10n) - await at(9n)).toBeCloseTo(5, 9);
});

it('names the missing ground recipe', async () => {
  const face = await plug.gives.ground.open(faces(false));
  expect(await face.of({ address, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
});

it('grows the same weathered rock on either side of a fine page edge and gives it to contact', async () => {
  const face = await plug.gives.ground.open(faces(true));
  const level = 18, mid = 2 ** (level - 1);
  const ask = async (i: number) => {
    const reply = await face.of({ address: address + '>ground 0/' + level + '/' + i + '/' + mid, moment: 0n });
    if (!reply.ok) throw new Error(reply.error.kind);
    return reply.value;
  };
  const left = await ask(mid - 1), right = await ask(mid);
  const row = (ground: typeof right) => ground.contactGround.relief.heights(0, level, mid * CELLS, mid * CELLS, 2);
  expect(row(left)).toEqual(row(right));
  const sample = right.at({ direction: [1, 0, 0], cellM: texelM(radiusM, level) });
  if (!sample.ok) throw new Error(sample.error.kind);
  expect(sample.value.reliefM).toBe(row(right)[0]);
  const coarse = await face.of({ address: address + '>ground 0/2/1/1', moment: 0n });
  if (!coarse.ok) throw new Error(coarse.error.kind);
  expect(coarse.value.at({ direction: [1, 0, 0], cellM: texelM(radiusM, level) })).toEqual(sample);
  const land = right.thingGround.ground.land!;
  expect(land.skins?.length).toBeGreaterThan(0);
  const weathered = makePage(world(land, radiusM), 0, level, mid, mid);
  const original = makePage(world({ ...land, skins: undefined }, radiusM), 0, level, mid, mid);
  expect(weathered.midM + weathered.height[2 * (STORE + 1)]!).toBeCloseTo(sample.value.reliefM, 4);
  expect(weathered.height).not.toEqual(original.height);
  const patch = samplePatch(world(land, radiusM), { face: 0, level, i: mid, j: mid }, 2);
  expect(patch.waterDepthM?.[0]).toBe(1);
  expect(weathered.share).not.toEqual(original.share);
  expect(weathered.state[4 * (STORE + 1) + 1]).toBe(255);
});

it('covers a cube corner exactly once on each meeting face', () => {
  const d = 1 / Math.sqrt(3);
  const cells = groundFootprint(radiusM, [d, d, d], 0, 60);
  expect(cells.map(c => c.tile.face)).toEqual([0, 2, 4]);
});

it('offers the roof over a cut bank to things without opening an unfinished ground page', async () => {
  const level = 16, i = 2 ** (level - 1);
  const mid = direction(0, 2 ** -level, 2 ** -level);
  const base = groundHeight(world({ ...surface.land, made: 'moon' }, radiusM), finestLevel(radiusM))(mid);
  const cliff = makeGroundTile({ ...tile.address, ground: { face: 0, level, i, j: i } },
    Array.from({ length: STORE * STORE }, (_, n) => ({ x: n % STORE, y: Math.floor(n / STORE), deltaM: n % STORE > 45 ? -30 : 0 })));
  const face = await plug.gives.ground.open(standIns({
    changes: { tile: (f: number, l: number, x: number, y: number) => f === 0 && l === level && x === i && y === i ? cliff : undefined },
    climate: { at: () => succeeded({ annualRainMYr: 1, annualRunoffMYr: 1, seaLevelKelvin: 295, warmestMonthKelvin: 300,
      coldestMonthKelvin: 290, windMS: [0, 1, 0], windSpeedMS: 1, soilWetness: 0.5 }) },
    waters: { at: () => succeeded({ bodyKind: 'ground-water', present: true, surfacePresent: false, liquid: 'water',
      warmthK: 295, waterTableM: base - 10, flowVectorBodyMS: [0, 1, 0] }) },
    minerals: { at: () => succeeded({ rockId: 'limestone', minerals: { calcite: 1 }, formation: { crustAgeGyr: 4 }, matter: { coatShare: 0 } }) },
  }, undefined, faces(true)));
  const answer = await face.of({ address: address + '>ground 0/16/32768/32768', moment: 0n });
  if (!answer.ok) throw new Error(answer.error.kind);
  const { land, thingGround, contactGround } = answer.value;
  const atM = mid.map(c => c * (radiusM + base)) as typeof mid;
  const nearby = contactGround.nearby(atM, 24);
  if (!nearby.ok) throw new Error(nearby.error.kind);
  expect(nearby.value.caves?.length).toBeGreaterThan(0);
  expect(thingGround.ground.land!.passages).toContainEqual(expect.objectContaining({ kind: 'cave' }));
  expect(thingGround.scene.spheres[0]!.land).toBe(thingGround.ground.land);
  expect(land!.passages).toBeUndefined();
  const first = thingGround.ground.land!.passages![0]!;
  expect(pageLand(answer.value, () => false)).toEqual(succeeded(land));
  const finished = pageLand(answer.value, passage => passage.seed === first.seed);
  if (!finished.ok) expect.fail(finished.error.kind);
  expect(finished.value.passages).toEqual([first]);
  const groundFace: Face<Ground> = { of: async asked => {
    expect(asked).toEqual({ address: address + '>ground 0/16/32768/32768', moment: 92n });
    return answer;
  } };
  const take = standIns({ ground: groundFace });
  const delivered = await addressedLand({ asked: { address, moment: 92n }, take, roofReady: () => false }, { face: 0, level, i, j: i });
  expect(delivered).toEqual(succeeded({ land, radiusM }));
  const maker = addressedMaker({ asked: { address, moment: 92n }, take, roofReady: (_, p) => p.seed === first.seed }, {
    stop() {}, ask(job, done) { done(job.land, 0); },
  });
  const sent = await new Promise((done, refuse) => {
    maker.ask({ land: surface.land as typeof finished.value, radiusM, face: 0, level, i, j: i }, done, refuse);
  });
  expect(sent).toEqual(finished.value);
  maker.stop();
});

it('reports the wind-shaped sand resolved by the surface and leaves it out of still air', async () => {
  const sample = async (speed: number) => {
    const face = await plug.gives.ground.open(standIns({
      minerals: { at: () => succeeded({ rockId: 'sandstone', minerals: { quartz: 1 }, formation: { crustAgeGyr: 4 }, matter: { coatShare: 1 } }) },
      waters: { at: () => succeeded({ surfacePresent: false }) },
      climate: { at: () => succeeded({ annualRainMYr: 0, seaLevelKelvin: 320, warmestMonthKelvin: 333,
        coldestMonthKelvin: 310, windMS: [0, speed, 0], windSpeedMS: speed, soilWetness: 0 }) },
    }, undefined, faces(true)));
    const reply = await face.of({ address, moment: 0n });
    if (!reply.ok) throw new Error(reply.error.kind);
    const point = reply.value.at({ direction: [1, 0, 0], cellM: 0.005 });
    if (!point.ok) throw new Error(point.error.kind);
    expect(Number.isFinite(point.value.reliefM)).toBe(true);
    return point.value.forms?.map(f => f.id);
  };
  expect(await sample(10)).toContain('sand ripples');
  expect(await sample(0)).not.toContain('sand ripples');
});

it('includes the containing district even on an exact dyadic corner at every latitude', () => {
  for (let i = 0; i < 256; i++) {
    const d = direction(i % 6, (i % 17 - 8) / 9, (i % 23 - 11) / 12);
    expect(groundFootprint(radiusM, d, 0, 512).length).toBeGreaterThan(0);
  }
});

it('opens one dated ground source for neighbouring pages and names each wait until handoff or cancellation', async () => {
  const inputs = faces(true);
  let opened = 0;
  const counted: Take = async name => {
    if (name === 'crust') opened++;
    return inputs(name);
  };
  const face = await plug.gives.ground.open(counted);
  const groundFace: Face<Ground> = face;
  const source = { asked: { address, moment: 92n }, take: standIns({ ground: groundFace }), roofReady: () => false };
  const maker = addressedMaker(source, { stop() {}, ask(job, done) { done(job.land, 0); } });
  const tile = { radiusM, face: 0, level: 13, i: 4096, j: 4096, land: surface.land as Parameters<typeof maker.ask>[0]['land'] };
  const read = (i: number) => new Promise((done, refuse) => maker.ask({ ...tile, i }, done, refuse, 'screen', () => 74));
  const first = read(tile.i), second = read(tile.i + 1);
  const cancel = maker.ask({ ...tile, i: tile.i + 2 }, () => expect.fail('Cancelled tile reached a worker'), expect.fail);
  expect(maker.opening?.()).toHaveLength(3);
  cancel?.();
  expect(maker.opening?.()).toHaveLength(2);
  expect(maker.opening?.()[0]).toMatchObject({ state: 'opening ground source', askedPx: 74, about: address + '>ground 0/13/4096/4096' });
  const pages = await Promise.all([first, second]);
  expect(opened).toBe(1);
  expect(pages[0]).not.toBe(pages[1]);
  expect(maker.opening?.()).toEqual([]);
  const independent = await addressedLand(source, { ...tile, i: tile.i + 1 });
  expect(independent).toEqual(succeeded({ land: pages[1], radiusM }));
  maker.stop();
});

it('shares one opening across worker tiles and opens again on a new date', async () => {
  const { districtJob } = await import('../../../../../../../src/kinds/land/planet/land/page/district');
  const { NONE } = await import('../../../../../../../src/universe/common');
  const { SIDE } = await import('../../../../../../../src/kinds/land/planet/land/ground/under');
  const opened: bigint[] = [], asked: string[] = [];
  const job = districtJob(() => {
    const take = faces(true);
    const traced: Take = async name => {
      asked.push(name);
      return take(name);
    };
    const face = plug.gives.ground.open(traced);
    const groundFace: Face<Ground> = { async of(here) {
      opened.push(here.moment);
      return (await face).of(here);
    } };
    return standIns({ ground: groundFace });
  });
  const make = (i: number, ticks = '10') => job.run({
    ...ground, i, land: { ...surface.land, made: 'moon' }, radiusM, side: SIDE,
    district: { universe: { seed: 1, how: NONE }, address, ticks },
  });
  const pending = Promise.all([make(1), make(2)]);
  const pages = await pending;
  expect(pages.every(page => page.ok)).toBe(true);
  expect(opened).toEqual([10n]);
  expect(asked.sort()).toEqual(['changes', 'climate', 'crust', 'minerals', 'waters']);
  expect((await make(1, '11')).ok).toBe(true);
  expect(opened).toEqual([10n, 11n]);
});

it('starts water and climate as soon as the crust permits them while minerals and changes are still pending', async () => {
  const requested: string[] = [];
  const inputs = faces(true);
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  const delayed: Take = async name => {
    requested.push(name);
    if (name === 'changes' || name === 'minerals') await held;
    return inputs(name);
  };
  const face = await plug.gives.ground.open(delayed);
  const opening = face.of({ address, moment: 1n });
  await vi.dynamicImportSettled();
  const before = requested.slice();
  release();
  expect((await opening).ok).toBe(true);
  expect(before.sort()).toEqual(['changes', 'climate', 'crust', 'minerals', 'waters']);
});
