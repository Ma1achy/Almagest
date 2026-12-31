import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { strangeWorldMaps } from '../../../../../../src/kinds/land/planet/strange/maps';
import { STRANGE_WORLDS } from '../../../../../../src/makers/cosmos/strange/catalogue';
import { metalFrostAltitudeM } from '../../../../../../src/makers/cosmos/strange/laws';

const POLE: Vector3 = [0, 0, 1], EQUATOR: Vector3 = [1, 0, 0];

it('maps the figure, weight and air of every strange world', () => {
  for (const record of STRANGE_WORLDS) {
    const maps = strangeWorldMaps(record);
    expect(new Set(maps.map(map => map.id)).size, record.id).toBe(maps.length);
    for (const map of maps) for (const d of [POLE, EQUATOR]) expect(Number.isFinite(map.read(d)), record.id + ' ' + map.id).toBe(true);
  }
});

it('weighs more at the poles of a world that its spin has flattened', () => {
  const record = STRANGE_WORLDS.find(world => world.shape.kind === 'oblate')!;
  const gravity = strangeWorldMaps(record).find(map => map.id === 'strange-gravity')!;
  expect(gravity.read(POLE)).toBeGreaterThan(gravity.read(EQUATOR));
});

it('measures the metal frost from the height of the ground', () => {
  const record = STRANGE_WORLDS.find(world => metalFrostAltitudeM(world) !== null)!, frostM = metalFrostAltitudeM(record)!;
  expect(strangeWorldMaps(record).some(map => map.id === 'strange-frost')).toBe(false);
  const frost = strangeWorldMaps(record, d => d[2] * 2 * frostM).find(map => map.id === 'strange-frost')!;
  expect(frost.read(POLE)).toBeCloseTo(frostM, 6);
  expect(frost.read(EQUATOR)).toBeCloseTo(-frostM, 6);
});
