import { expect, it } from 'vitest';
import { add, dot, len, scale, unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { CELLS } from '../../../../../../src/core/math/geometry/cube';
import { childFrame, PC_PER_KM, positionAt, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { cellsRound, closestGround, type NearGround } from '../../../../../../src/engine/run/things/place';
import { above } from '../../../../../../src/engine/simulate/solid/ground/contact';
import { Feet } from '../../../../../../src/engine/simulate/solid/feet';
import { groundOf } from '../../../../../../src/kinds/land/planet/maps/ground';
import { landmarks } from '../../../../../../src/kinds/land/planet/land/made/landmarks';
import { elevation } from '../../../../../../src/kinds/land/planet/land/ground/weathering';
import { STRANGE_WORLDS } from '../../../../../../src/makers/cosmos/strange/catalogue';
import { altitudeOver, datumOf, figureRiseM, placedOver, plumbUp, standingOn } from '../../../../../../src/makers/land/planet-sites/land/ground/datum';
import { steep } from '../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { sheet, world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { flight, facing } from '../../../../../../src/ui/flight/travel';

// source: the Earth's mass and size, turning once in 3.5 hours
const radiusM = 6.371e6, gravity = 9.82;
const { shape } = STRANGE_WORLDS.find(record => record.id === 'fast-spinner')!;
const datum = datumOf({ ...shape, meanRadiusM: radiusM, massKg: 5.9722e24, spinPeriodS: 12600, momentOfInertiaFactor: 0.33 })!;
const plain = { seed: 42, gravity, oldestGyr: 0.8 }, flattened = { ...plain, datum };
const places: readonly [string, Vector3][] = [['the equator', [1, 0, 0]], ['the middle', unit([1, 0.3, 1])], ['the pole', unit([1e-3, 0, 1])]];
const body = { radiusM, land: { datum } };

it('has a figure whose equator and pole lie hundreds of kilometres from its mean ball', () => {
  expect(figureRiseM(datum, radiusM, [1, 0, 0])).toBeGreaterThan(3e5);
  expect(figureRiseM(datum, radiusM, [0, 0, 1])).toBeLessThan(-6e5);
});

it.each(places)('tells relief, slope and height over the ground at %s as on a round ball', (_, d) => {
  const over = elevation(world(flattened, radiusM), d, 1000), control = elevation(world(plain, radiusM), d, 1000);
  expect(over.page.reliefM![4]).toBeCloseTo(control.heightM, 6);
  for (const k of [0, 1, 2]) expect(over.rise[k]).toBeCloseTo(control.rise[k]!, 9);
  const at = placedOver(body, d, 10);
  expect(altitudeOver(body, at)).toBeCloseTo(10, 6);
});

it('maps and marks a flattened world as the round one with the same relief', () => {
  const heights = groundOf(flattened, radiusM).ground.heights, control = groundOf(plain, radiusM).ground.heights;
  expect(heights.every((h, i) => Math.abs(h - control[i]!) < 1e-2)).toBe(true);
  expect(landmarks(flattened, radiusM)).toEqual(landmarks(plain, radiusM));
});

it('tells no slope where only the figure falls', () => {
  const level = 12, half = CELLS / 2 * 2 ** level, page = sheet(world(flattened, radiusM), 0, level, half * 1.5, half, 3, 3);
  page.reliefM!.fill(40);
  expect(len(steep({ radiusM }, 0, level, page, 1, 1))).toBeLessThan(1e-9);
  expect(len(steep({ radiusM }, 0, level, { ...page, reliefM: undefined }, 1, 1))).toBeGreaterThan(0.02);
});

it.each(places)('lets a walker stand on a dry plain at %s, and swim where the plain is drowned', (_, d) => {
  const figure = standingOn(body)!, on = (reliefM: number) => new Feet('plain', { radiusM, gravity, figure, sea: true, waves: () => 0, version: () => 0, height: way => figureRiseM(datum, radiusM, unit(way)) + reliefM }, 1.7);
  const up = plumbUp(datum, d), ahead = unit(add([0, 1, 0], up, -up[1]));
  const go = (reliefM: number, eyeM: number) => {
    const feet = on(reliefM), start = placedOver(body, d, eyeM), right = unit([up[1] * ahead[2] - up[2] * ahead[1], up[2] * ahead[0] - up[0] * ahead[2], up[0] * ahead[1] - up[1] * ahead[0]]);
    let eye = start;
    for (let n = 0; n < 240; n++) eye = feet.go(eye, ahead, right, { forward: 0, right: 0, up: 0, fast: false }, NO_PUTS) ?? eye;
    return { feet, movedM: len(add(eye, start, -1)), eye };
  };
  const dry = go(40, 41.7);
  expect(dry.feet.stands).not.toBe('water');
  expect(dry.movedM).toBeLessThan(0.6);
  expect(go(-40, 0.2).feet.stands).toBe('water');
});
const NO_PUTS: never[] = [];

it.each(places)('finds the cells about an eye at %s, and its height while the ground is waited for', (_, d) => {
  const near: NearGround = { body: 'A1', frame: 'ground', radiusM, gravity, seed: 1, land: flattened, eyeM: placedOver(body, d, 41.7), highM: figureRiseM(datum, radiusM, d) + 40 };
  expect(cellsRound(near, 50, 200).length).toBeGreaterThan(8);
  expect(closestGround([{ ...near, body: 'far', radiusM: 1, land: undefined, eyeM: [1e4, 0, 0] }, near])).toBe(near);
  const frame = childFrame(universeFrame(), { id: 'ground', kind: 'body', unitPc: PC_PER_KM / 1000 }), { riseM } = standingOn(body)!;
  expect(above({ frame, ground: frame, radius: radiusM, waits: true, levelM: riseM }, positionAt(frame, placedOver(body, d, 500)))).toBeCloseTo(500, 3);
});

it('flies from pole to equator without a way through the bulge', () => {
  const pose = (d: Vector3, heightM: number) => ({ at: placedOver(body, d, heightM), rows: facing(scale(d, -1), [0, 1, 0]) });
  const surfaceM = (way: Vector3) => radiusM + figureRiseM(datum, radiusM, way);
  for (const [from, to] of [[[0, 0, 1], [1, 0, 0]], [[1, 0, 0], [0, 0, 1]]] as [Vector3, Vector3][]) {
    const way = flight(pose(from, 30), pose(to, 30), { centre: [0, 0, 0], radius: surfaceM(to), surfaceM });
    for (let i = 0; i <= 200; i++) expect(altitudeOver(body, way.at(i / 200).at)).toBeGreaterThan(29);
  }
  expect(dot(plumbUp(datum, [1, 0, 0]), [1, 0, 0])).toBeCloseTo(1, 9);
});
