import { CORAL_RECORDS } from '../../../../../src/makers/life/reef/records';
import { expect, it, vi } from 'vitest';
import { reefJobs, type ReefRequest } from '../../../../../src/makers/life/reef/standing';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../src/core/result';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { Eye } from '../../../../../src/engine/render/level/world';
import type { WorldAsk } from '../../../../../src/engine/render/level/open-world';
import { GROUND_SIDE } from '../../../../../src/engine/render/debug-picture/surface/sphere';
import { cellLevel } from '../../../../../src/engine/run/things/place';
import { LEVELS } from '../../../../../src/engine/simulate/things/laid-kind';
import { seaLife } from '../../../../../src/kinds/life/sea-life/world';
import { openWaters } from '../../../../../src/makers/land/waters/face';
import { KELP_RECORD } from '../../../../../src/makers/life/reef/records';
import reef from '../../../../../src/makers/life/reef/plug';
import { steps } from '../../../../../src/universe/time/clock';
import type { Spot, Take } from '../../../../../src/universe/address/faces';
import type { WetAsk } from '../../../../../src/session/waters/ahead-jobs';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { standIns } from '../../../names/stand-in';
import { valueOf } from '../../../names/value';

const sea = vi.hoisted((): { take?: Take } => ({}));
vi.mock('../../../../../src/engine/run/jobs', () => ({
  hasWorkers: () => true,
  work: () => ({ request: async (source: typeof reefJobs, job: 'grow' | 'wet', request: ReefRequest | WetAsk) => job === 'wet'
    ? (await import('../../../../../src/session/waters/ahead-jobs')).waterJobs(() => sea.take!).jobs.wet.run(request as WetAsk) : source.jobs[job].run(request as ReefRequest) }),
}));

it('places seeded sea growth and a moving school through the standing host on an inhabited bed', async () => {
  const radiusM = 6000000;
  const water = valueOf(openWaters({
    seed: 23, radiusM, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0, waterShare: 0.7,
    warmthK: 299, pressurePa: 101325, airMolarMassKgMol: 0.029, bedHeightM: () => -7,
    climateAt: () => ({ warmthK: 299, windEastMS: 5, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }),
  }));
  const frame = childFrame(universeFrame(), { id: 'bed', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const level = cellLevel(radiusM, KELP_RECORD.spacingM) - Math.log2(GROUND_SIDE);
  const tile = { face: 0, level, i: 2 ** (level - 1), j: 2 ** (level - 1) };
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A3', ground: tile });
  const pointsM = Array.from({ length: (GROUND_SIDE + 1) ** 2 }, (): [number, number, number] => [radiusM - 7, 0, 0]);
  const parent = { address, pictureKey: address, frame, picturePage: () => ({ tile, radiusM, pointsM, names: [], shares: new Float32Array() }) };
  const take = standIns({
    life: { evolution: { stage: 'reef' } },
    light: { incident: () => succeeded({ directNmgy: [1, 1, 1], skyNmgy: [1, 1, 1] }) },
    waters: { at: ({ direction, cellM }: Spot) => {
      const read = water.at({ dir: direction, footprintM: cellM }, 0n);
      return read.ok ? read : failed({ kind: 'outside-law', law: 'waters', says: read.error.kind });
    } },
    ground: { radiusM, at: ({ direction }: Spot) => succeeded({ normal: direction, reliefM: -7, figureRiseM: 0, looseM: 0, rockId: 'basalt' }) },
    substances: { at: () => succeeded({ why: 'basalt' }) },
    climate: { at: () => succeeded({ kelvin: 299, annualMeanKelvin: 299, warmestMonthKelvin: 300, coldestMonthKelvin: 298 }) },
  });
  sea.take = take;
  const at = async (time: bigint) => {
    let wake: () => void;
    const next = () => new Promise<void>(resolve => { wake = resolve; });
    const watersReady = next();
    const world = await reef.world.open({ take, seed: 5, how: { imagined: 0, peoples: 0 }, wake: () => wake(), cause: () => 0 });
    const eye = { at: { frame, offset: [radiusM - 4, 0, 0], cell: [0, 0, 0] }, time, focalPx: 40, camera: { width: 100 } } as Eye;
    const source = world.levels({ request: { pictureBands: {} } } as WorldAsk).reef!;
    expect([...source.here(parent, eye)]).toEqual([]);
    await watersReady;
    // the sea answers first, then the job of its wet places
    const site = await vi.waitFor(() => { const [found] = source.here(parent, eye); expect(found).toBeDefined(); return found!; });
    const out = new FlatScene();
    const habitatReady = next();
    expect(source.flat(site, eye, out, 10, 0)).toEqual([site.address]);
    await habitatReady;
    const grown = next(), waits = source.flat(site, eye, out, 10, 0);
    expect(world.faults).toEqual([]);
    expect(waits).toEqual([site.address]);
    await grown;
    out.clear();
    source.flat(site, eye, out, 10, 0);
    expect(world.faults).toEqual([]);
    return out.standing;
  };
  const first = await at(0n);
  const swimmers = first.filter(entry => entry.item.data.of.ask.reef.swimmer);
  expect(swimmers.length).toBeGreaterThan(0);
  expect(swimmers[0]!.kind).toBe(seaLife);
  expect(swimmers[0]!.item.pieces).not.toEqual((await at(steps(1)))[0]!.item.pieces);
  expect(swimmers[0]!.item.pieces).toEqual((await at(0n))[0]!.item.pieces);
  expect(first.every(entry => entry.item.data.mats.every(Number.isFinite))).toBe(true);
});

it('feeds actual coral and kelp growth through the existing sea mesh levels', () => {
  const record = CORAL_RECORDS[0]!;
  const swell = { heightM: 1, headingRad: 0, periodS: 8, bedDepthM: 6, gravityMS2: 9.81 };
  const forms = [
    { colony: { record, level: 4, seed: 12, sizeM: record.sizeM[0] } },
    { kelp: { seed: 12, depthM: 6, stipes: KELP_RECORD.stipeCountRange[0], level: 2, swell, timeS: 1 } },
  ];
  for (const form of forms) {
    const made = reefJobs.jobs.grow.run({ form, incidentByBandWm2: new Array(16).fill(1) });
    expect(made.length).toBeGreaterThan(0);
    const { shape } = made[0]!;
    expect(shape.mats.every(Number.isFinite)).toBe(true);
    const mesh = seaLife.jobs![`cut${LEVELS - 1}`]!.run(shape.of);
    expect(mesh.index.length).toBeGreaterThan(0);
    expect(mesh.words.length).toBeGreaterThan(0);
  }
});
