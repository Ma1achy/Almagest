import { expect, it } from 'vitest';
import { dot, len, sub, unit } from '../../../../src/core/math/vec';
import { System, type World } from '../../../../src/journey/worlds/system';
import { datumOf, datumRadiusM } from '../../../../src/makers/land/planet-sites/land/ground/datum';
import { STRANGE_WORLDS } from '../../../../src/makers/cosmos/strange/catalogue';

const DEG = Math.PI / 180, shape = STRANGE_WORLDS.find(({ id }) => id === 'fast-spinner')!.shape, datum = datumOf(shape)!;
const sun: World = { id: 'sun', name: 'sun', kind: 'star', parent: null, mu: 1.327e20, radius: 6.96e8, reach: 1e14, pole: [0, 0, 1] };
const world: World = { id: 'fast', name: 'fast', kind: 'planet', parent: 'sun', orbit: { a: 1.5e11, e: 0, inc: 0, node: 0, peri: 0, turn: 0, period: 3.156e7 }, mu: 4e14, radius: shape.meanRadiusM, reach: 1e9,
  pole: unit([.3, -.2, .9]), day: 9000, datum };
const system = new System([sun, world]);

it.each([45, -45, 0, 90])('stands over the figure of a world that turns fast, upright to its level ground, at %s degrees', latDeg => {
  const lat = latDeg * DEG, lon = .7, tS = 1234, { r, up } = system.spot('fast', lat, lon, 250, tS);
  const way = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)] as const;
  expect(len(r)).toBeCloseTo(datumRadiusM(datum, [...way]) + 250, 3);
  expect(len(up)).toBeCloseTo(1, 12);
  // source: a figure is level, so its plumb line stands upright on the ground between two places near by
  const beside = (north: number, east: number) => system.spot('fast', lat + north, lon + east, 0, tS).r, level = [sub(beside(1e-4, 0), beside(-1e-4, 0)), sub(beside(0, 1e-4), beside(0, -1e-4))];
  for (const along of level) if (len(along) > 1) expect(Math.abs(dot(unit(along), up))).toBeLessThan(1e-3);
  const leans = Math.acos(Math.min(1, dot(unit(r), up))) / DEG;
  if (Math.abs(latDeg) === 45) expect(leans).toBeGreaterThan(1); else expect(leans).toBeLessThan(.05);
  const toward = system.spotToward('fast', unit(r), 250, tS);
  for (let k = 0; k < 3; k++) { expect(toward.r[k]!).toBeCloseTo(r[k]!, 3); expect(toward.up[k]!).toBeCloseTo(up[k]!, 9); }
});

it('tells how high a star stands from the level ground, and not from the line to the middle', () => {
  const to = unit(system.from('fast', 'sun', 0).r), places = [0, 1, 2, 3, 4, 5].map(lon => system.spot('fast', 45 * DEG, lon, 0, 0));
  for (const place of places) expect(system.highOver('fast', place, 'sun', 0)).toBeCloseTo(dot(place.up, to), 3);
  expect(Math.max(...places.map(place => Math.abs(system.highOver('fast', place, 'sun', 0) - dot(unit(place.r), to))))).toBeGreaterThan(.01);
});
