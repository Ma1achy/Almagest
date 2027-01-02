import { expect, it, vi } from 'vitest';
import { EJECTION, ropeThreads } from '../../../../../src/kinds/cosmos/star/corona/white';
import type { StellarJob, stellarJobs } from '../../../../../src/kinds/cosmos/star/jobs';
import { childFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import type { StarNow } from '../../../../../src/makers/cosmos/magnetism/star/gives';
import { openStars } from '../../../../../src/kinds/cosmos/star/picture/host.gpu';
import { StarTableCache } from '../../../../../src/kinds/cosmos/star/picture/cache';
import { packStars, type StarInput } from '../../../../../src/kinds/cosmos/star/picture/pack';
import { starRecordFromSphere } from '../../../../../src/kinds/cosmos/star/picture/records';
import { SunRows } from '../../../../../src/kinds/cosmos/star/sun';
import stellar from '../../../../../src/kinds/cosmos/star/plug';
import { LAID, spotsOf } from '../../../../../src/kinds/cosmos/star/sun/sunspots';
import { magnetismFrom } from '../../../../../src/session/deep-field/faces';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { placed } from '../../../../../src/session/star-systems/scene';
import type { PlaceAsked } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { formSystem } from '../../../../../src/universe/systems/make';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { steps, type Moment } from '../../../../../src/universe/time/clock';
import { succeeded } from '../../../../../src/core/result';
import { mockGpuDevice } from '../../../helpers/gpu';
import { valueOf } from '../../../names/value';

const spec = { seed: 23, mass: 1, age: 0.6, metals: 0 };
const system = formSystem(spec), galaxy = '10/273/448/247/0', address = placeKey({ galaxy, star: [8, 12, 3, 0, 17], body: 'A' });
const births: Plug = { id: 'births-here', name: 'Births', ticket: 'test', gives: { births: { open: async () => ({ of: async () => succeeded({ system, ageMyr: 600 } as never) }) } } };
const magnetism: Plug = { id: 'magnetism-here', name: 'Magnetism', ticket: 'test', reads: ['births'], gives: { magnetism: { from: ['births'], open: async take => magnetismFrom(take) } } };
const take = () => facesFor([births, magnetism, stellar as Plug], { seed: 23, how: NONE })(stellar as Plug);
const sphereAt = (moment: Moment) => placed(system, childFrame(sceneFrame(1), { id: 'here', kind: 'system', unitPc: 1e-12 }), moment, null).spheres.find(({ id }) => id === 'A')!;
const dateWithSpots = steps(5e6);

async function surfaceAt(moment: Moment): Promise<StarNow> {
  return valueOf(await valueOf(await take()('stars')).of({ address, moment }));
}

function drawnPoles(laid: StarInput['laid'], moment: Moment): number {
  const record = starRecordFromSphere(sphereAt(moment), address, galaxy, moment);
  const eye: [number, number, number] = [record.positionM[0], record.positionM[1], record.positionM[2] + 8 * record.radiusM];
  const sight = { eye, camera: (v: readonly number[]) => [v[0], -v[1]!, -v[2]!], ray: () => [0, 0, 1] } as unknown as StarInput['sight'];
  const packed = valueOf(packStars([{ record, sight, frame: 0, unitM: 1, emitterId: 1, laid }], { width: 320, height: 200, focalPx: 400 }, valueOf(channelsOf(visibleBands)), new StarTableCache()));
  const sunAt = new Uint32Array(packed.headers.buffer)[26]!;
  return packed.tables[4 * sunAt + SunRows.float('count')]!;
}

it('asks the dated surface for the star that stands in the picture', async () => {
  const asked: PlaceAsked[] = [], moment = dateWithSpots + 12345n, record = starRecordFromSphere(sphereAt(moment), address, galaxy, moment);
  const device = Object.assign(mockGpuDevice().device, { adapterInfo: {}, limits: {} });
  const host = await openStars({ device } as never, async face => face === 'stars'
    ? succeeded({ of: async (one: PlaceAsked) => { asked.push(one); return surfaceAt(one.moment).then(succeeded); } }) as never
    : Promise.reject(new Error('The picture of stars asks ' + face)));
  const floats = Float32Array.from([...Array(8).fill(0), 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  const [x, y, z] = record.positionM;
  host.prepare({
    camera: { width: 320, height: 200, sensorShortMm: 200, focalLength_mm: 400 }, scene: { spaces: [{ frame: { unitPc: 1 }, stars: [record] }] }, reading: { faults: [] },
    points: { light: { bands: visibleBands, revision: 1 }, view: { rows: { stride: 20, floats }, eye: () => [x, y, z + 8 * record.radiusM] } },
  } as never);
  await Promise.resolve();
  expect(asked).toEqual([{ address, moment: dateWithSpots / LAID * LAID }]);
  host.destroy();
});

it('draws the spots and the field of that surface, and none before it has answered', async () => {
  const { laid } = await surfaceAt(dateWithSpots);
  expect(laid!.pairs.length).toBeGreaterThan(0);
  expect(drawnPoles(undefined, dateWithSpots)).toBe(0);
  expect(drawnPoles(laid!, dateWithSpots)).toBe(laid!.poles.length);
});

it('lays the same groups for the picture, the sampler and the flares, and others at another date', async () => {
  const star = await surfaceAt(dateWithSpots), [largest] = spotsOf(star.laid!), again = await surfaceAt(dateWithSpots), later = await surfaceAt(dateWithSpots + steps(200 * 86400));
  const cellM = 1e5, at = (direction: [number, number, number]) => valueOf(star.skin({ direction, cellM })).temperatureK;
  const pair = [...star.laid!.pairs].sort((a, b) => b.area - a.area)[0]!;
  expect(at(pair.plus)).toBeLessThan(0.85 * star.laid!.t0);
  expect(largest!.radius).toBeCloseTo(Math.sqrt(2 * pair.area), 12);
  expect(again.laid).toEqual(star.laid);
  expect(later.laid!.pairs.map(({ uid }) => uid)).not.toEqual(star.laid!.pairs.map(({ uid }) => uid));
});

it('cools a star by its spots once: the drawn spots, not a dimmer star as well', () => {
  for (const day of [0, 3, 6, 9]) {
    const moment = steps(day * 86400 + 20000), star = sphereAt(moment), sphere = { ...star, star: { ...star.star!, day: 2 * 86400 } }, record = starRecordFromSphere(sphere, address, galaxy, moment);
    expect(record.variability.spotTemperatureScale).not.toBe(1);
    expect(record.temperatureK).toBeCloseTo(sphere.temperatureK, 6);
  }
});

it('asks a worker for the threads of an eruption, draws the star without them meanwhile and with them after', async () => {
  const laid = (await surfaceAt(dateWithSpots)).laid!, sphere = sphereAt(dateWithSpots), record = starRecordFromSphere({ ...sphere, star: { ...sphere.star!, thrown: EJECTION } }, address, galaxy, dateWithSpots);
  const eye = [record.positionM[0], record.positionM[1], record.positionM[2] + 8 * record.radiusM], sight = { eye, camera: (v: readonly number[]) => [v[0], -v[1]!, -v[2]!], ray: () => [0, 0, 1] } as unknown as StarInput['sight'];
  let answer: ((made: { points: Float32Array }) => void) | undefined, asked = 0;
  const request = (source: typeof stellarJobs, job: StellarJob, ask: never) => job === 'rope' ? new Promise(done => { asked++; answer = done; }) : Promise.resolve(source.jobs[job].run(ask));
  const cache = new StarTableCache((() => ({ request })) as unknown as ConstructorParameters<typeof StarTableCache>[0]);
  const pack = () => valueOf(packStars([{ record, sight, frame: 0, unitM: 1, emitterId: 1, laid }], { width: 320, height: 200, focalPx: 400 }, valueOf(channelsOf(visibleBands)), cache));
  await vi.waitFor(() => { pack(); expect(asked).toBe(1); }, { timeout: 60_000, interval: 20 });
  const meanwhile = pack();
  expect(meanwhile.starCount).toBe(1);
  expect(meanwhile.threadPass).toBeUndefined();
  expect(asked).toBe(1);
  answer!({ points: ropeThreads(EJECTION, [0, 0, 8], 4) });
  await vi.waitFor(() => { expect(pack().threadPass).toBeDefined(); }, { timeout: 10_000, interval: 10 });
}, 120_000);
