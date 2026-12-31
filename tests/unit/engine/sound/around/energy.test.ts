import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { hear } from '../../../../../src/engine/sound/hear';
import { emit } from '../../../../../src/engine/sound/emit';
import { renderFarSum, sumOf } from '../../../../../src/makers/shared/sound/far-sum';
import { loudestHz } from '../../../../../src/makers/shared/sound/wave/spectrum';
import { medium, RATE, record, spectrum, sure } from '../ask';
import { around, stone } from '../scape';
import { Listener, soundingAt } from '../../../../../src/engine/sound/around/scene';

it('keeps the firing line of distant engines inside the octave', () => {
  const air = medium('earth-air'), drive = record('ship-hull');
  const member = { count: 40, record: { ...drive, parts: [drive.parts[0]!] } };
  const sum = sure(sumOf({ id: 'engines', members: [member], swellS: 2, swellDepth: 0 }, 4, RATE,
    (m, seed, seconds) => hear(m.record, { seed, start: 0n, count: RATE * seconds, sampleRateHz: RATE }, { outside: air, cabin: air })));
  const far = spectrum(renderFarSum(sum, 5, 0n, 4 * RATE, RATE).pressurePa);
  expect(Math.abs(loudestHz(far) - 90)).toBeLessThan(12);
  const fraction = far.binsPa2.slice(6, 11).reduce((a, b) => a + b, 0) / far.powerPa2;
  expect(fraction).toBeGreaterThan(0.65);
});

it('uses bed material, wetness and the actual acoustic power of the breaking area', () => {
  const here = around({ sea: true });
  const wet = { ...here, substances: succeeded({ at: () => succeeded({ recipe: stone, wet: 0.8 }) } as never) };
  const water = soundingAt(wet).sounding.find(s => s.make.law === 'surf')!;
  expect(water.make.stuffs?.shore).toEqual(stone);
  expect(water.make.ground?.wet).toBe(0.8);
  const scene = new Listener(0).hear(wet).scene;
  const source = scene.sources.find(s => s.address === water.address)!;
  const powerW = source.power.reduce((sum, p) => sum + p, 0);
  expect(powerW).toBeCloseTo(water.powerW!, 9);
  const pressure = sure(emit(source, 0n, RATE * 8, scene.medium!));
  const measuredW = spectrum(pressure).bandsPa2.reduce((sum,p) => sum + p, 0) / (scene.medium!.densityKgM3 * scene.medium!.soundMps);
  expect(measuredW / powerW).toBeCloseTo(1, 4);
});

it('hears a moving sheet from the ice face even without breakers', () => {
  const here = around({ sea: true });
  const sample = sure(sure(here.waters).at({ direction: [1,0,0], cellM: 2 }));
  const waters = succeeded({ at: () => succeeded({ ...sample, iceThicknessM: 0.08, iceCoverShare: 0.7,
    sound: { ...sample.sound, surfAcousticPowerWm2: 0, iceGrindShare: 0.5 } }) });
  expect(soundingAt({ ...here, waters }).sounding.some(s => s.make.law === 'ice-crack' && s.make.numbers.thicknessM === 0.08)).toBe(true);
});

it('resolves a single moving drive from its journey, shaft and work', async () => {
  const { trafficAt } = await import('../../../../../src/engine/sound/around/sources/people');
  const here = around({}), positionM = here.walker.atM;
  const carrier = { positionM, way: 'road', address: here.address, heading: [1,0,0], speedMps: 12, driveWorkW: 800, material: 'steel' };
  const vehicles = {
    at: ({cellM}: {cellM: number}) => succeeded(cellM > 1
      ? { flow: [{ positionM, way: 'road', count: 1, driveWorkW: 800 }], carriers: [], parts: [] }
      : { flow: [], carriers: [], parts: [carrier] }),
    why: async () => succeeded({ kind: 'working-design', design: { vehicle: {
      dimensions: {widthM: 2}, movement: {shaftRevsPerS: 32, turnsPerM: 0.5},
    } } }),
  };
  const traffic = await trafficAt(vehicles as never, here.walker, here.seed);
  expect(traffic.sounding).toHaveLength(1);
  const sound = traffic.sounding[0]!;
  expect(sound.make.numbers.shaftHz).toBe(32);
  expect(sound.velocityMps).toEqual([12,0,0]);
  expect(sound.powerW).toBeCloseTo(0.0008, 8);
  const twice = { ...carrier, driveWorkW: 1600 };
  const louder = await trafficAt({ ...vehicles, at: () => succeeded({ flow: [], carriers: [twice], parts: [] }) } as never, here.walker, here.seed);
  expect(louder.sounding[0]!.powerW).toBe(2 * sound.powerW!);
});

it('asks for submerged breaking bubbles at the frequency supplied by the water, without airborne wind', () => {
  const here = around({ windMps: 5, sea: true });
  const sample = sure(sure(here.waters).at({ direction: [1,0,0], cellM: 2 }));
  const waters = succeeded({ at: () => succeeded({ ...sample, surfaceLevelM: 3,
    sound: { ...sample.sound, minnaertBubbleHz: 1850 } }) });
  const sounds = soundingAt({ ...here, waters }).sounding;
  expect(sounds.length).toBeGreaterThan(0);
  expect(sounds.every(s => s.make.law === 'bubbles' && s.make.numbers.bubbleHz === 1850)).toBe(true);
  const water = medium('water');
  const peak = (bubbleHz: number) => loudestHz(spectrum(sure(hear(record('bubbles'), {
    seed: 3, start: 0n, count: RATE, sampleRateHz: RATE, causes: { bubbleHz },
  }, { outside: water, cabin: water })).pressurePa));
  expect(peak(1850) / peak(925)).toBeCloseTo(2, 0);
});

it('names the missing face and its giver where the sound should be', () => {
  const silent = soundingAt(around({})).silent;
  expect(silent.find(s => s.layer === 'town')?.why).toContain('settlements');
});

it('finds the same six closest callers without probing every occupied cell', async () => {
  const { animalLayer } = await import('../../../../../src/engine/sound/around/sources/animals');
  const here = around({ animals: true }), web = sure(sure(here.life).web({ direction: [0,0,1], heightM: 0, cellM: 20 }));
  const dense = { ...web, species: web.species.map(s => ({ ...s, densityPerM2: 30 })) };
  let reads = 0;
  const layer = animalLayer({
    ...here, life: succeeded({ ...sure(here.life), web: () => succeeded(dense) }),
    groundM: direction => { reads++; return here.groundM(direction); },
  });
  expect(layer.sounding.map(s => s.make.seed)).toEqual([3142750678, 3498410833, 1998856680, 2036816567, 2883068971, 829051299, 4122422078]);
  expect(reads).toBeLessThanOrEqual(10);
});

it('apportions a town once and explains the contribution by its record', async () => {
  const { townLayer } = await import('../../../../../src/engine/sound/around/sources/people');
  const town = townLayer(around({ townPeople: 140 }));
  expect(town.sounding.reduce((sum, s) => sum + s.make.count!, 0)).toBe(7);
  for (const sound of town.sounding) expect(sound.why).toContain(record(sound.make.law).summary);
});
