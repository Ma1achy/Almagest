import { expect, it } from 'vitest';
import { attemptAsync, failed } from '../../../../src/core/result';
import type { JobSource } from '../../../../src/engine/run/jobs/queue';
import { plugs } from '../../../../src/session/plug/cards';
import type { Plug, TakeFor } from '../../../../src/session/plug/contract';

/** What is a world already: a job that is given one opens none, and stops here for want of it. */
const GIVEN = new Set<string | symbol>(['planet', 'land']), CLOCKS = new Set<string | symbol>(['ticks', 'hour', 'moment']);
/** An ask of every shape: each part of it is such an ask again, and reads as the number nought. */
const anyAsk: object = new Proxy(() => undefined, { get(_, name) {
  if (GIVEN.has(name)) return undefined;
  if (CLOCKS.has(name)) return '0';
  if (name === Symbol.toPrimitive || name === 'toString' || name === 'toJSON') return () => '0';
  if (name === Symbol.iterator) return () => [anyAsk, anyAsk, anyAsk][Symbol.iterator]();
  return name === 'then' ? undefined : name === 'length' ? 0 : anyAsk;
} });

/** The jobs of a system that open a world by its address, and of those the ones whose plan does not say which. */
async function worldsOf({ id: asker, jobs }: Pick<Plug, 'id' | 'jobs'>) {
  let takes = 0;
  const takeFor: TakeFor = () => { takes++; return async face => failed({ kind: 'not-in-yet', face, asker }); };
  const open = async (): Promise<readonly JobSource[]> => !jobs ? [] : typeof jobs === 'function' ? jobs(takeFor)
    : [...await jobs.open('eager', takeFor), ...await jobs.open('rest', takeFor)];
  const reading: string[] = [], unnamed: string[] = [], named: string[] = [];
  const own = (await open()).flatMap(({ id, jobs: made = {} }) => Object.keys(made).map(name => `${id} ${name}`));
  for (const name of new Set(own)) {
    // source: OURS, a source keeps the faces that one of its jobs took, so each job is asked of a source that is newly opened
    const job = (await open()).flatMap(({ id, jobs: made = {} }) => Object.entries(made).flatMap(([of, job]) => `${id} ${of}` === name ? [job] : []))[0]!;
    if (job.world) named.push(name);
    takes = 0;
    await attemptAsync(async () => job.run(anyAsk), why => ({ kind: 'stopped', why: String(why) }));
    if (!takes) continue;
    reading.push(name);
    if (!job.world) unnamed.push(name);
  }
  return { reading, unnamed, named };
}

const takesFaces = ({ jobs }: Plug) => typeof jobs === 'function' ? jobs.length > 0 : !!jobs && jobs.open.length > 1;

it('has every job that opens a world name it, so that the hand is told of it first and does not make it again', async () => {
  const found = await Promise.all(plugs.filter(takesFaces).map(worldsOf)), all = (of: 'reading' | 'unnamed' | 'named') => found.flatMap(one => one[of]).sort();
  // source: OURS, the telling of a world begins with its land, which would wait for itself
  // source: OURS, the first seas are there for the time before the climate and the map of a world, which the telling waits for; its land, its charter and its star are told apart
  expect(all('unnamed')).toEqual(['deep-field land', 'waters first-tile']);
  expect(all('named').filter(name => !all('reading').includes(name))).toEqual([]);
}, 120000);

it('finds a job that opens a world and does not say which', async () => {
  const world = () => undefined, plan = { estimateMs: 1 };
  const jobs = async (takeFor: TakeFor) => {
    let kept: ReturnType<TakeFor> | undefined;
    const run = ({ universe }: { universe: Parameters<TakeFor>[0] }) => kept ??= takeFor(universe);
    return [{ id: 'planted', jobs: { says: { ...plan, world, run }, silent: { ...plan, run }, given: { ...plan, run: ({ land }: { land: object }) => land } } }] as unknown as readonly JobSource[];
  };
  expect(await worldsOf({ id: 'planted', jobs })).toEqual({ reading: ['planted says', 'planted silent'], unnamed: ['planted silent'], named: ['planted says'] });
});
