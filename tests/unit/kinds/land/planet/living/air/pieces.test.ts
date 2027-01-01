import { expect, it } from 'vitest';
import { airMaterial } from '../../../../../../../src/engine/render/volume/air/profile';
import { skyBandsUm } from '../../../../../../../src/engine/render/light/sky/bands';
import { Jobs } from '../../../../../../../src/engine/run/jobs/queue';
import { Shelf, type Note } from '../../../../../../../src/engine/run/memory/shelf';
import { slices } from '../../../../../../../src/engine/run/memory/slices';
import { airOver } from '../../../../../../../src/kinds/land/planet/living/air/face';
import { openAirJobs, type AirRequest } from '../../../../../../../src/kinds/land/planet/living/air/jobs';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { UniverseChanges } from '../../../../../../../src/names/change/updates';
import type { Take } from '../../../../../../../src/universe/address/faces';
import type { AirOptics } from '../../../../../../../src/universe/systems/air/gives';
import { NONE } from '../../../../../../../src/universe/common';
import { succeeded } from '../../../../../../../src/core/result';
import { valueOf } from '../../../../../names/value';

const world = WORLDS.wet, width = 8, clear = { data: new Float32Array(64 * 9), width, layers: 2, cellM: 500, layerM: 500, sea: false, ice: false, rain: false };
const take = (async () => succeeded({ of: () => airOver({
  recipe: world, seed: 1, state: () => succeeded({ air: airMaterial(world)!, radiusM: 6.371e6, dust: { opticalDepth: .1, mixedDepthM: 800 }, reasons: [], inland: .5 }),
  lighting: () => succeeded({ lamps: [{ id: 'sun', eastNorthUp: [0, .8, .6], radiusRad: .00465, reflected: false, fluxWm2Um: skyBandsUm.map(() => 1500) }], albedo: [.1, .1, .1, .1], oxygenCdM2: 0, nightWm2SrUm: [0, 0, 0, 0] }),
  cells: function* () { yield; return succeeded(clear); },
}) })) as unknown as Take;
const ask: AirRequest = { seed: 1, how: NONE, address: '10/273/448/247/0>11/0/0/0/39>A1', ticks: '0', revision: 0, spot: { direction: [0, 0, 1], cellM: 500 }, changes: 'as made' };

async function inPieces(job: 'optics' | 'solve') {
  const source = openAirJobs(() => take), work = { ...source.jobs[job], sliceMs: () => 0 }, run = slices([{ id: source.id, jobs: { [job]: work } } as never]);
  let pieces = 1, last = await run({ id: 1, source: source.id, job, data: ask, slices: true });
  while (last && 'paused' in last.reply) {
    last = await run({ id: 1, step: 'resume' });
    pieces++;
  }
  return { pieces, made: last && 'made' in last.reply ? last.reply.made : undefined };
}

it('makes the optics of an air in pieces, told to stop at every one, and has the same numbers to the bit', async () => {
  const { pieces, made } = await inPieces('optics'), whole = valueOf(await openAirJobs(() => take).jobs.optics.run(ask)) as AirOptics;
  expect(pieces).toBeGreaterThan(20);
  const { solves, drop } = valueOf(made as Awaited<ReturnType<ReturnType<typeof openAirJobs>['jobs']['optics']['run']>>) as AirOptics;
  expect(solves).toHaveLength(whole.solves.length);
  solves.forEach((one, i) => {
    expect(one.share).toBe(whole.solves[i]!.share);
    expect(new Uint32Array(one.ask.profile.buffer)).toEqual(new Uint32Array(whole.solves[i]!.ask.profile.buffer));
  });
  expect(drop).toEqual(whole.drop);
});

it('takes the optics from the shelf at a second start, and makes them anew when somebody has changed the universe', async () => {
  const kept = new Map<string, { note: Note; made: object }>(), room = { get: async (name: string) => kept.get(name)?.made, put: async (note: Note, made: object) => { kept.set(note.name, { note, made }); },
    touch: async () => {}, drop: async () => {}, notes: async () => [...kept.values()].map(({ note }) => note) };
  const source = openAirJobs(() => take);
  let made = 0, nowMs = 0;
  const start = async (question: AirRequest) => {
    const shelf = new Shelf(room), jobs = new Jobs({ size: 1, run: async (_source, job, data) => { made++; return (source.jobs as unknown as Record<string, { run(data: unknown): Promise<object> }>)[job]!.run(data); }, stop() {} }, () => nowMs += 30, shelf);
    try { return await jobs.request(source, 'optics', question, 'screen'); } finally { await shelf.settled(); jobs.stop(); }
  };
  const first = await start(ask);
  expect(await start(ask)).toEqual(first);
  expect(made).toBe(1);
  const changes = new UniverseChanges({ seed: 1 }), before = changes.state;
  expect(new UniverseChanges({ seed: 1 }).state).toBe(before);
  const at = { galaxy: [10, 273, 448, 247, 0] } as never;
  changes.set(at, 'tone', 2);
  expect(changes.state).not.toBe(before);
  await start({ ...ask, changes: changes.state });
  expect(made).toBe(2);
  changes.undo();
  expect(changes.state).toBe(before);
});
