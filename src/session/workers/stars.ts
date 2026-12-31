import type { DrawSource } from '../../search/distance/galaxy';
import type { DrawQuestion, readDraw } from '../../search/distance/service';
import type { PreparedStars } from '../../search/distance/stellar-index';
import type { GalaxyRegionsAsk, YoungStarsResult } from '../../engine/render/volume/scene/jobs';
import { attemptAsync } from '../../core/result';
import type { Jobs } from '../../engine/run/jobs/queue';
import { CLUSTER_RANK } from '../../makers/cosmos/galaxy/physics/nebular/families';
import type { StellarRoot } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import { starPath, type StarQuestion, type StarReading } from '../../search/distance/addressed';
import { questionKey, rememberStar } from '../../search/distance/notes';
import type { Answer } from '../../universe/address/faces';
import { catalogueCauses } from '../web/recipe';
import { queuedDraw, queuedRecord } from '../galaxy/draw';
import { catalogueJobs, type PointAsk, type TreeAsk, type RootAsk } from './catalogue-plan';

const unavailable = (cause: unknown) => ({ kind: 'not-loaded', face: 'ages', why: String(cause) } as const);

function stellarCatalogue({ seed, how }: Pick<StarQuestion, 'seed' | 'how'>) {
  return { seed, causes: catalogueCauses(how), how };
}

export async function crewStar(jobs: Jobs, question: StarQuestion): Promise<Answer<StarReading>> {
  const path = starPath(question);
  if (!path.ok) return path;
  const { galaxy, star, now } = path.value;
  const catalogue = stellarCatalogue(question);
  const request = { address: galaxy, etaMpc: now.eta };
  const point: PointAsk = { question };
  if (star[0] && star[4] >= CLUSTER_RANK) {
    const found = await queuedRecord(catalogue, jobs, request);
    if (!found.ok) return found;
    point.record = found.value.record;
  } else {
    const made = await queuedDraw(catalogue, jobs, request, false);
    if (!made.ok) return made;
    const draw = point.draw = made.value;
    if (star[0]) {
      const root = await attemptAsync(() => jobs.request<Answer<StellarRoot>>(catalogueJobs, 'stellarRoot',
        { question, draw } satisfies RootAsk, 'screen'), unavailable);
      if (!root.ok) return root;
      if (!root.value.ok) return root.value;
      point.root = root.value.value;
    }
  }
  const read = await attemptAsync(() => jobs.request<Answer<StarReading>>(catalogueJobs, 'star', point, 'screen'), unavailable);
  if (!read.ok) return read;
  const reply = read.value;
  if (reply.ok) rememberStar({ key: questionKey(question), reading: reply.value }, jobs);
  return reply;
}

export async function crewYoungStars(jobs: Jobs, ask: GalaxyRegionsAsk): Promise<YoungStarsResult['result']> {
  const { interstellarJobs } = await import('../../engine/render/volume/scene/jobs');
  return (await jobs.request<YoungStarsResult>(interstellarJobs, 'young-stars', ask, 'screen')).result;
}

export async function crewDraw(jobs: Jobs, question: DrawQuestion, source?: DrawSource,
  visit?: Parameters<typeof readDraw>[1]): Promise<Answer<PreparedStars>> {
  const made = source ? await source.read() : visit ? await queuedDraw(stellarCatalogue(visit), jobs,
    { address: question.galaxy, etaMpc: visit.etaMpc }, false) : undefined;
  if (made && !made.ok) return made;
  const input: TreeAsk = { question, draw: made?.value };
  const read = await attemptAsync(() => jobs.request<Answer<PreparedStars>>(catalogueJobs, 'stellarDraw', input, 'screen'),
    cause => ({ kind: 'not-loaded', face: 'star-tree', why: String(cause) } as const));
  return read.ok ? read.value : read;
}
