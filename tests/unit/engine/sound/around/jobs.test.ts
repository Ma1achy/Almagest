import { expect, it } from 'vitest';
import type { Take } from '../../../../../src/universe/address/faces';
import { standIns } from '../../../names/stand-in';
import { WHOLE_UNIVERSE } from '../../../../../src/universe/address/place-key';
import { steps } from '../../../../../src/universe/time/clock';
import { address, around, walker } from '../scape';
import { sure } from '../ask';
import { answerJobs } from '../../../../../src/engine/run/jobs/crew';
import { jobKey } from '../../../../../src/engine/run/jobs/queue';
import { openSound } from '../../../../../src/engine/sound/addressed';
import { requestSound, soundJobs, soundPlan, soundRequest } from '../../../../../src/engine/sound/around/jobs';
import { Listener, type Soundscape } from '../../../../../src/engine/sound/around/scene';

const universe = { seed: 7, how: { imagined: 0, peoples: 0 } };
const query = soundRequest(universe, address, 0n, walker);

it('opens no local makers on the page and asks only for the combined footprint in the first job', async () => {
  const calls: string[] = [];
  const scene = around({ windMps: 7, rainMmH: 2 });
  const base = standIns({
    waters: { of: async () => scene.waters },
    weather: { of: async () => scene.weather },
    life: { of: async () => scene.life },
    ground: { of: async () => scene.ground },
    contact: { of: async () => scene.contact },
    peoples: { of: async () => scene.peoples },
    vehicles: { of: async () => scene.vehicles },
    substances: { of: async () => scene.substances },
    changes: { records: [] },
    planet: { airShares: { o2: 0.21 } },
  });
  const take: Take = name => {
    calls.push(name);
    return base(name);
  };
  const entry = sure(await openSound(take, universe).of({ address: WHOLE_UNIVERSE, moment: 0n }));
  expect(sure(await entry.universe!(address))).toEqual(universe);
  expect(calls).toEqual(['changes']);
  const run = answerJobs(soundJobs(() => take));
  const { reply } = await run({ id: 1, job: 'sum', source: soundPlan.id, data: query });
  expect(calls.sort()).toEqual(['changes', 'ground', 'planet', 'waters', 'weather']);
  await run({ id: 2, job: 'sum', source: soundPlan.id, data: { ...query, cell: [1, 0, 5] } });
  expect(calls.filter(name => name === 'planet')).toHaveLength(1);
  expect(reply).toMatchObject({ made: { ok: true } });
  if ('made' in reply) {
    const answer = structuredClone(reply.made) as { value: Soundscape };
    expect(answer.value.scene.sources).toHaveLength(1);
    expect(answer.value.scene.paths).toHaveLength(1);
  }
});

it('shares a prefetch within the same cell and hour but separates earlier hours, steps and recipes', () => {
  const key = (q: typeof query) => jobKey(soundPlan, 'sum', q);
  expect(key(soundRequest(universe, address, steps(3599), walker))).toBe(key(query));
  expect(key(soundRequest(universe, address, -1n, walker))).not.toBe(key(query));
  expect(key({ ...query, speedMps: 0 })).not.toBe(key(query));
  expect(key({ ...query, universe: { ...universe, seed: 3 } })).not.toBe(key(query));
  expect(key({ ...query, cell: [3, 4, 5] })).not.toBe(key(query));
});

it('returns worker failures with the name of the face', async () => {
  const answer = await requestSound({ request: () => Promise.reject(new Error('crew closed')) }, query, 'near');
  expect(answer).toMatchObject({ ok: false, error: { kind: 'not-loaded', face: 'sound', why: 'Error: crew closed' } });
});

it('keeps early reflections in enclosed rooms when outdoor sweeps are disabled', () => {
  const { scene } = new Listener(0).hear(around({ walls: 4 }));
  expect(scene.paths?.some(p => p.order === 1)).toBe(true);
});
