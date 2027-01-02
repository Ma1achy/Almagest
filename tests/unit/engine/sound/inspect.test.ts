import { expect, it } from 'vitest';
import { emit } from '../../../../src/engine/sound/emit';
import { inspectSound, sceneInRoom, type SoundAsk } from '../../../../src/engine/sound/inspect.dev';
import { SAMPLE_RATE_HZ } from '../../../../src/makers/shared/sound/time';
import { sure } from './ask';

const ask = { action: 'ears', names: ['footstep'], start: 0n, seconds: 0.3, seed: 2, causes: {}, stuffs: {}, wet: 0, many: 1 } satisfies SoundAsk;

it('uses the room floor material at the foot, as well as on reflected paths', () => {
  const shingle = sure(sceneInRoom({ ...ask, stuffs: { floor: 'shingle' } }));
  const snow = sure(sceneInRoom({ ...ask, stuffs: { floor: 'snow' } }));
  const pressures = (room: typeof shingle) => sure(emit(room.sources[0]!, 0n, SAMPLE_RATE_HZ, room.medium!));
  const dry = pressures(shingle), soft = pressures(snow);
  expect(dry.some((value, i) => value !== soft[i])).toBe(true);
});

it('accepts the sound record controls in the room', () => {
  const room = sure(sceneInRoom({ ...ask, stuffs: { ground: 'snow' }, causes: { weightKg: 80 } }));
  expect(room.sources[0]?.make).toMatchObject({ numbers: { weightKg: 80 }, stuffs: { ground: 'snow' } });
});

it('auditions a physical thunder arrival when the clock time is omitted', () => {
  const thunder = { ...ask, action: 'hear', names: ['thunder'], seconds: 0.3 };
  const before = sure(inspectSound(thunder));
  const arrival = sure(inspectSound({ ...thunder, start: undefined }));
  expect(before).toHaveProperty('rmsPa', 0);
  expect(arrival).toHaveProperty('rmsPa', expect.any(Number));
  expect((arrival as { rmsPa: number }).rmsPa).toBeGreaterThan(0);
});
