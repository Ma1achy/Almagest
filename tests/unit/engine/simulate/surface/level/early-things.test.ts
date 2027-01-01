import { afterEach, expect, it, vi } from 'vitest';
import { direction, faceOf, finestLevel } from '../../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { placeTerrain, type PlaceTerrain } from '../../../../../../src/engine/run/fields/terrain';
import { ItemIndex } from '../../../../../../src/engine/run/things/items';
import { Placer, placing, settingsOf, type PlaceAsk, type Placed } from '../../../../../../src/engine/run/things/place';
import { Jobs, jobKey, type Done } from '../../../../../../src/engine/run/jobs/queue';
import { groundOf } from '../../../../../../src/engine/simulate/surface/frame';
import { nearGrounds } from '../../../../../../src/engine/simulate/surface/level/near-grounds';
import { twoSuns, type BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { looseStones } from '../../../../../../src/kinds/land/loose-stones/world';
import { groundJobs, pageOf } from '../../../../../../src/kinds/land/planet/land/page/work';
import { climateOf, terrainOf } from '../../../../../../src/kinds/land/planet/requests';
import { herb } from '../../../../../../src/kinds/life/herb/world';
import { redDeer } from '../../../../../../src/kinds/life/red-deer/world';
import { tree } from '../../../../../../src/kinds/life/tree/world';
import { atOnce } from '../../../../../../src/makers/cosmos/galaxy/slices';
import { holdPage } from '../../../../../../src/makers/land/planet-sites/land/ground/held';
import { groundHeight, world, type Land } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { globeSteps, type Globe, type GroundClimate } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { held, letGlobesGo } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';

const radiusM = 6.2e6;
const kinds = [looseStones, herb, tree, redDeer];
const chosen = { 'loose-stones': { amount: 2 }, herb: { amount: 1 }, tree: { amount: 1 }, 'red-deer': { amount: 3 } };
const area = {
  coast: (heightM: number) => heightM > 4 && heightM < 50,
  lowland: (heightM: number) => heightM > 130 && heightM < 400,
  upland: (heightM: number) => heightM > 650,
};
afterEach(() => { vi.unstubAllGlobals(); letGlobesGo(); });

function locations(land: Land, terrain: PlaceTerrain) {
  const high = groundHeight(world(land, radiusM, terrain), finestLevel(radiusM));
  return Object.entries(area).map(([name, fits]) => {
    for (let n = 0; n < 1024; n++) {
      const up = direction(n % 6, 2 * (n * 0.61803398875 % 1) - 1, 2 * (n * 0.41421356237 % 1) - 1);
      if (Math.abs(up[2]) > 0.38) continue;
      const heightM = high(up);
      if (fits(heightM)) return { name, up, heightM };
    }
    throw new Error(`Fixture seed ${land.seed} has no ${name} sample`);
  });
}

function placingAt(land: Land, up: Vector3, heightM: number) {
  const scene: BodyScene = { frame: twoSuns().frame, detailed: 1, time: 0n, spheres: [{
    id: 'world', position: [0, 0, 0], radiusM, temperatureK: 0, albedo: 0.2, gravity: land.gravity, land,
  }] };
  const frame = groundOf(scene, 'world'), eye = up.map(x => x * (radiusM + heightM + 2)) as Vector3;
  const axes: [Vector3, Vector3, Vector3] = [[0, 1, 0], [0, 0, 1], [1, 0, 0]];
  const now = { time: 0n, in: () => ({ eye, metres: 1, axes }) };
  const asks: { ask: PlaceAsk; px: number }[] = [], delivered: Done<Placed>[] = [];
  const queue = {
    know() {}, retain() {}, begin() {}, hopeless: () => false, take: () => delivered.splice(0),
    ask(_source: unknown, _job: string, ask: PlaceAsk, px: number) { asks.push({ ask, px }); },
  } as unknown as Jobs;
  const index = new ItemIndex(), placer = new Placer(index), source = placing(kinds);
  function update() {
    asks.length = 0;
    const { grounds } = nearGrounds(scene, now, kinds, chosen, () => queue);
    const inView = grounds.map(ground => ({ ...ground, view: { axes, width: 960, height: 600 } }));
    placer.update(kinds, inView, kind => settingsOf(kind, chosen[kind.id as keyof typeof chosen]), () => queue, source, 800);
    return asks;
  }
  const run = (ask: PlaceAsk) => source.jobs!.cell!.run(ask) as Placed;
  function under(ask: PlaceAsk) {
    const { face, u, v } = faceOf([...up]), width = 2 ** ask.cell.level;
    return ask.cell.frame === frame && ask.cell.at[0] === face &&
      ask.cell.at[1] === Math.floor((u + 1) * width / 2) && ask.cell.at[2] === Math.floor((v + 1) * width / 2);
  }
  return { update, under, run, index, turn: () => { axes[2] = [-1, 0, 0]; }, deliver(ask: PlaceAsk, made: Placed) {
    delivered.push({ key: jobKey(source, 'cell', ask), made });
  } };
}

it.each([11, 20261])('places generated coast, lowland and upland from seed %i while the globe is held back', async seed => {
  vi.stubGlobal('Worker', class {});
  const planet = { ...WORLDS.wet, seed, rivers: false };
  const land = { seed, gravity: planet.gravity, oldestGyr: planet.age, planet, grown: true };
  const ask = { planet, radiusM };
  const timings: Record<string, { earlyMs: number; finishedMs: number }> = {};
  let charter!: ReturnType<typeof groundJobs.charter.run>, climate!: GroundClimate;
  let releaseClimate!: () => void, releaseGlobe!: (globe: Globe) => void;
  const gate = new Promise<void>(done => { releaseClimate = done; });
  const jobs = new Jobs({ size: 1, stop() {}, async run(_, job) {
    if (job === 'charter') return charter = groundJobs.charter.run(ask);
    if (job === 'climate') {
      await gate;
      return climate = groundJobs.climate.run({ ...ask, told: charter });
    }
    return new Promise<{ globe: Globe }>(done => {
      expect(job).toBe('globe');
      releaseGlobe = globe => done({ globe });
    });
  } });
  try {
    const finished = terrainOf(jobs, planet, radiusM, 'screen', undefined, undefined, () => {});
    await vi.waitFor(() => expect(placeTerrain(planet, radiusM)).toHaveProperty('settled', true));
    const terrain = placeTerrain(planet, radiusM)!;
    const told = new Set<number>();
    const probes = locations(land, terrain).map(({ name, up, heightM }) => {
      const placement = placingAt(land, up, heightM);
      const { face } = faceOf([...up]);
      if (!told.has(face)) expect(placement.update()).toHaveLength(0);
      told.add(face);
      const tile = { face, level: 0, i: 0, j: 0 };
      holdPage(land, radiusM, tile, pageOf({ ...tile, land, radiusM, side: 4, preview: charter }).page);
      const asks = placement.update();
      expect(new Set(asks.map(({ ask }) => ask.kind))).toEqual(new Set(['loose-stones']));
      return { name, placement };
    });
    releaseClimate();
    await vi.waitFor(() => expect(releaseGlobe).toBeTypeOf('function'));
    expect(held(planet, radiusM)).toBeUndefined();
    const counts = new Map<string, number>();
    const early = probes.flatMap(({ name, placement }) => {
      const asks = placement.update(), under = asks.flatMap(({ ask }) => placement.under(ask) ? [ask] : []);
      expect(new Set(under.map(ask => ask.kind)), name).toEqual(new Set(kinds.map(kind => kind.id)));
      const beforeTurn = new Map(asks.map(({ ask, px }) => [JSON.stringify([ask.kind, ask.cell]), px]));
      placement.turn();
      const afterTurn = new Map(placement.update().map(({ ask, px }) => [JSON.stringify([ask.kind, ask.cell]), px]));
      expect(afterTurn, name).toEqual(beforeTurn);
      return under.map(ask => {
        const time = performance.now(), made = placement.run(ask);
        const weight = made.items.reduce((sum, item) => sum + (item.pieces?.length ?? 1), 0);
        counts.set(ask.kind, (counts.get(ask.kind) ?? 0) + weight);
        timings[ask.kind] ??= { earlyMs: 0, finishedMs: 0 };
        timings[ask.kind]!.earlyMs += performance.now() - time;
        placement.deliver(ask, made);
        return { name, placement, ask, made };
      });
    });
    for (const kind of [looseStones, herb, tree]) expect(counts.get(kind.id), kind.id).toBeGreaterThan(0);
    for (const { placement } of probes) {
      placement.update();
      expect(placement.index.size).toBeGreaterThan(0);
    }
    const standing = probes.map(({ placement }) => Array.from(placement.index.all(), entry => entry.key));
    expect(held(planet, radiusM)).toBeUndefined();
    const direct = atOnce(globeSteps(planet, radiusM, { ...charter, air: climate.air }));
    releaseGlobe(direct);
    await finished;
    expect(held(planet, radiusM)).toBe(direct);
    for (const [i, { placement }] of probes.entries()) {
      placement.update();
      expect(Array.from(placement.index.all(), entry => entry.key)).toEqual(standing[i]);
    }
    for (const { name, placement, ask, made } of early) {
      const time = performance.now(), again = placement.run({ ...ask, terrain: undefined });
      timings[ask.kind]!.finishedMs += performance.now() - time;
      expect(again, `${name} ${ask.kind} ${ask.cell.layer}`).toEqual(made);
    }
    console.log(seed, timings);
  } finally {
    jobs.stop();
  }
}, 60_000);

it('admits a routed world after drainage even when the weather job fails', async () => {
  vi.stubGlobal('Worker', class {});
  const planet = { ...WORLDS.wet, seed: 904 }, land = { seed: planet.seed, gravity: planet.gravity, oldestGyr: planet.age, planet };
  const charter = groundJobs.charter.run({ planet, radiusM }), climate = groundJobs.climate.run({ planet, radiusM, told: charter });
  function finish(steps: ReturnType<typeof globeSteps>) {
    let turns = 0;
    let next = steps.next();
    while (!next.done) {
      turns++;
      next = steps.next();
    }
    return { globe: next.value, turns };
  }
  const reference = finish(globeSteps(planet, radiusM, { ...charter, air: climate.air }));
  const { globe, turns } = finish(globeSteps(planet, radiusM, { ...charter, ...climate }));
  expect(turns).toBeLessThan(reference.turns);
  expect(globe.rivers.length).toBeGreaterThan(0);
  expect({ ...globe, ms: 0 }).toEqual({ ...reference.globe, ms: 0 });
  const { up, heightM } = locations(land, globe)[1]!;
  const tile = { face: faceOf([...up]).face, level: 0, i: 0, j: 0 };
  holdPage(land, radiusM, tile, pageOf({ ...tile, land, radiusM, side: 4, preview: charter }).page);
  const placement = placingAt(land, up, heightM);
  const calls: string[] = [];
  let drain!: () => void, refuseWeather!: (why: Error) => void;
  const jobs = new Jobs({ size: 1, stop() {}, async run(_, job) {
    calls.push(job);
    switch (job) {
      case 'charter': return charter;
      case 'climate': return climate;
      case 'globe': return new Promise<{ globe: Globe }>(done => { drain = () => done({ globe }); });
      case 'weather': return new Promise<never>((_, refuse) => { refuseWeather = refuse; });
      default: throw new Error(`Unexpected fixture job ${job}`);
    }
  } });
  try {
    const opening = climateOf(jobs, planet, radiusM, 'screen', undefined, undefined, () => {});
    const failure = expect(opening).rejects.toThrow('weather unavailable');
    await vi.waitFor(() => expect(drain).toBeTypeOf('function'));
    expect(placement.update()).toHaveLength(0);
    drain();
    await vi.waitFor(() => expect(refuseWeather).toBeTypeOf('function'));
    expect(held(planet, radiusM)).toBe(globe);
    expect(new Set(placement.update().map(({ ask }) => ask.kind))).toEqual(new Set(kinds.map(kind => kind.id)));
    refuseWeather(new Error('weather unavailable'));
    await failure;
    expect(placement.update().length).toBeGreaterThan(0);
    expect(calls).toEqual(['charter', 'climate', 'globe', 'weather']);
  } finally {
    jobs.stop();
  }
}, 60_000);
