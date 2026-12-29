import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { emit, powerOf } from '../../../../src/engine/sound/emit';
import { mediumNamed } from '../../../../src/engine/sound/medium/media';
import { cueMake } from '../../../../src/engine/sound/around/cue';
import { Listener, soundingAt } from '../../../../src/engine/sound/around/scene';
import { heardNow } from '../../../../src/engine/sound/heard-now';
import { around, walker } from './scape';
import { sure } from './ask';

const laws = (scene: Parameters<typeof around>[0]) => new Set(soundingAt(around(scene)).sounding.map(s => s.make.law));
const air = sure(mediumNamed('earth-air'))!;

it('sounds a wood from its wind, crowns, animals and the walker', () => {
  const wood = { windMps: 5, cover: { share: 0.8, heightM: 20 }, animals: true };
  expect(laws(wood)).toEqual(new Set(['wind-leaves', 'animal-call', 'footstep']));
  const first = soundingAt(around(wood)), again = soundingAt(around(wood));
  expect(again).toEqual(first);
  const beasts = first.sounding.filter(s => s.make.law === 'animal-call');
  expect(beasts.filter(s => !s.make.count).length).toBeGreaterThan(0);
  expect(beasts.find(s => s.make.count)?.why).toContain('as a sum');
  expect(soundingAt(around(wood, { ...walker, speedMps: 0 })).silent).toContainEqual({ layer: 'steps', why: 'nobody is walking' });
});

it('sounds surf from the water about, and a town from the people in it', () => {
  expect(laws({ windMps: 5, sea: true }).has('surf')).toBe(true);
  expect(laws({ sea: false }).has('surf')).toBe(false);
  const town = soundingAt(around({ townPeople: 800 })).sounding.filter(s => s.kind === 'voices');
  expect(new Set(town.map(s => s.make.law))).toEqual(new Set(['footstep', 'animal-call', 'fire']));
  expect(town.some(s => (s.make.count ?? 1) > 1)).toBe(true);
  expect(soundingAt(around({})).silent.some(s => s.layer === 'town' && s.why.includes('off'))).toBe(true);
});

it('rains on the rock it finds', () => {
  expect(laws({ rainMmH: 8 }).has('rain-rock')).toBe(true);
});

it('carries nothing where there is no air', () => {
  const scape = new Listener().hear(around({ pressurePa: 0, windMps: 9, cover: { share: 0.8, heightM: 20 } }));
  expect(scape.scene.medium).toBeNull();
  expect(scape.scene.sources).toEqual([]);
  expect(scape.silent.some(s => s.why.includes('vacuum'))).toBe(true);
});

it('rings in a stone chamber and not in the open', () => {
  const cave = new Listener().hear(around({ walls: 4 })), open = new Listener().hear(around({}));
  expect(cave.enclosed).toBe(true);
  expect(open.enclosed).toBe(false);
  expect(cave.scene.tail!.energy.some(step => step.some(x => x > 0))).toBe(true);
  expect(open.scene.tail).toBeNull();
  const bounced = cave.scene.paths!.filter(p => p.order > 0);
  expect(bounced.length).toBeGreaterThan(0);
  expect(heardNow(cave.scene).heard.length).toBeGreaterThan(0);
});

it('gives the camera its own knocks and rings', () => {
  const make = sure(cueMake('ok', 0n, 3));
  const heard = sure(emit({ address: 'camera', kind: 'interface', place: { frame: { } } as never, velocity: [0, 0, 0], reach: 1, power: [0, 0, 0, 0, 0, 0, 0, 0], make }, 0n, 24000, air));
  expect(heard.some(x => Math.abs(x) > 1e-4)).toBe(true);
});

it('adds the powers of many that do not keep step', () => {
  const make = { law: 'wind-leaves', seed: 4, numbers: { windMs: 6 } };
  const total = (count: number) => sure(powerOf({ ...make, count }, air)).reduce((a, b) => a + b, 0);
  expect(total(4) / total(1)).toBeCloseTo(4, 1);
  expect(total(64) / total(1)).toBeGreaterThan(48);
  expect(total(64) / total(1)).toBeLessThan(80);
  expect(succeeded(total(1))).toEqual(succeeded(total(1)));
});
