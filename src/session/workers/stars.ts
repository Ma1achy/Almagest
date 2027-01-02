import type { DrawSource } from '../../search/distance/galaxy';
import type { DrawQuestion, readDraw } from '../../search/distance/service';
import type { PreparedStars } from '../../search/distance/stellar-index';
import type { GalaxyRegionsAsk, RegionShareAsk, RegionShareResult } from '../../engine/render/volume/scene/jobs';
import { attemptAsync, failed, succeeded } from '../../core/result';
import type { RegionShare, Regions } from '../../makers/cosmos/galaxy/laws/nebulae';
import { cosmologyIn } from '../../universe/common';
import type { GalaxyRecord } from '../../universe/interface';
import { read, written } from '../../universe/time/clock';
import type { StarNear, StarsNearAsk } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import { nowAt, timeLimitWords } from '../../universe/time/now';
import type { Jobs } from '../../engine/run/jobs/queue';
import type { Errand, Reason } from '../../engine/run/jobs/priority';
import { heard, noteFault } from '../../core/workers/spawn';
import { sayFault } from '../../universe/address/faces';
import type { StarPlace } from '../../universe/address';
import { inOwnCell } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { isComposed } from '../../makers/cosmos/galaxy/scene/galaxy-spec';
import { CLUSTER_RANK } from '../../makers/cosmos/galaxy/physics/nebular/families';
import type { StellarRoot } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import type { StarQuestion, StarReading } from '../../search/distance/addressed';
import { galaxyPath, starPath } from '../../search/distance/known';
import { questionKey, rememberStar } from '../../search/distance/notes';
import type { Answer } from '../../universe/address/faces';
import { catalogueCauses } from '../web/recipe';
import { queuedDraw, queuedRecord, type DrawRequest } from '../galaxy/draw';
import { catalogueJobs, type CellAsk, type NearAsk, type PointAsk, type TreeAsk, type RootAsk } from './catalogue-plan';

const unavailable = (cause: unknown) => ({ kind: 'not-loaded', face: 'ages', why: String(cause) } as const);

function stellarCatalogue({ seed, how }: Pick<StarQuestion, 'seed' | 'how'>) {
  return { seed, causes: catalogueCauses(how), how };
}

export async function crewStar(jobs: Jobs, question: StarQuestion): Promise<Answer<StarReading>> {
  const path = starPath(question);
  if (!path.ok) return path;
  const { galaxy, star, now } = path.value, before = await jobs.kept<Answer<StarReading>>(catalogueJobs, 'star', { question });
  const request = { address: galaxy, etaMpc: now.eta };
  const reply = before?.ok ? before : await foundStar(jobs, question, request, star);
  if (!reply.ok) return reply;
  rememberStar({ key: questionKey(question), reading: reply.value }, jobs);
  if (reply.value.unproven) heard(prove(jobs, question, request, star), 'Counting the stars around ' + question.address);
  return reply;
}

async function foundStar(jobs: Jobs, question: StarQuestion, request: DrawRequest, star: StarPlace): Promise<Answer<StarReading>> {
  const inCluster = star[4] >= CLUSTER_RANK;
  if (!star[0] || !inCluster && !inOwnCell(star)) return pointStar(jobs, question, request, star, 'pressed');
  const found = await queuedRecord(stellarCatalogue(question), jobs, request, { reason: 'pressed', of: question.address });
  if (!found.ok) return found;
  const { record, params } = found.value;
  if (inCluster) return readPoint(jobs, { question, record }, 'pressed');
  if (isComposed(params)) return pointStar(jobs, question, request, star, 'pressed');
  const read = await attemptAsync(() => jobs.request<Answer<StarReading>>(catalogueJobs, 'cellStar', { question, record } satisfies CellAsk, 'pressed'), unavailable);
  if (!read.ok) return read;
  // source: OURS, the cell alone does not know the clusters beside it, so a star that it lacks is looked for with them
  return read.value.ok ? read.value : pointStar(jobs, question, request, star, 'pressed');
}

async function prove(jobs: Jobs, question: StarQuestion, request: DrawRequest, star: StarPlace) {
  const proven = await pointStar(jobs, question, request, star, 'chosen');
  if (!proven.ok) noteFault(`${question.address}: ${sayFault(proven.error)}`);
}

async function pointStar(jobs: Jobs, question: StarQuestion, request: DrawRequest, star: StarPlace, why: Reason): Promise<Answer<StarReading>> {
  const reason = { reason: why, of: question.address }, catalogue = stellarCatalogue(question);
  // source: OURS, the root holds all of the galaxy that a star in a cell of its own hangs on besides its shape
  const before = star[0] ? await jobs.kept<Answer<StellarRoot>>(catalogueJobs, 'stellarRoot', { question: { ...question, address: request.address } } satisfies RootAsk) : undefined;
  if (before?.ok) {
    const found = await queuedRecord(catalogue, jobs, request, reason);
    if (!found.ok) return found;
    if (!isComposed(found.value.params)) return readPoint(jobs, { question, record: found.value.record, root: before.value }, reason);
  }
  if (star[0]) {
    const whole = await madeRoot(jobs, question, request, reason);
    return whole.ok ? readPoint(jobs, { question, ...whole.value }, reason) : whole;
  }
  const made = await queuedDraw(catalogue, jobs, request, false, reason);
  return made.ok ? readPoint(jobs, { question, draw: made.value }, reason) : made;
}

async function madeRoot(jobs: Jobs, asked: Omit<StarQuestion, 'address'>, request: DrawRequest, reason: Errand): Promise<Answer<Required<Pick<PointAsk, 'draw' | 'root'>>>> {
  const question = { ...asked, address: request.address }, catalogue = stellarCatalogue(question);
  const young = youngOf(jobs, question, queuedRecord(catalogue, jobs, request, reason), reason), made = await queuedDraw(catalogue, jobs, request, false, reason);
  if (!made.ok) return made;
  const regions = await young;
  if (!regions.ok) return regions;
  const root = await attemptAsync(() => jobs.request<Answer<StellarRoot>>(catalogueJobs, 'stellarRoot', { question, draw: made.value, young: regions.value } satisfies RootAsk, reason), unavailable);
  if (!root.ok) return root;
  return root.value.ok ? succeeded({ draw: made.value, root: root.value.value }) : root.value;
}

// source: OURS, a faint star waits for the root of its galaxy, so hands at rest make that of the galaxy one is in; a star is always read at tick zero
export async function rootAhead(jobs: Jobs, { seed, how, address }: Omit<StarQuestion, 'moment'>, etaMpc: number): Promise<Answer<void>> {
  const question = { seed, how, address, moment: 0n }, path = galaxyPath(question);
  if (!path.ok) return path.error.kind === 'nothing-there' ? succeeded(undefined) : path;
  if (path.value.now.eta !== etaMpc || await jobs.kept(catalogueJobs, 'stellarRoot', { question } satisfies RootAsk)) return succeeded(undefined);
  const made = await madeRoot(jobs, question, { address, etaMpc }, 'search');
  return made.ok ? succeeded(undefined) : made;
}

async function readPoint(jobs: Jobs, point: PointAsk, reason: Errand): Promise<Answer<StarReading>> {
  const read = await attemptAsync(() => jobs.request<Answer<StarReading>>(catalogueJobs, 'star', point, reason), unavailable);
  return read.ok ? read.value : read;
}

// source: OURS, as many shares as the hands of a laptop
const SHARES = 6;
type YoungStars = Answer<readonly (Regions | null)[]>;
export async function crewYoungStars(jobs: Jobs, ask: GalaxyRegionsAsk, known?: GalaxyRecord, reason: Errand = 'screen'): Promise<YoungStars> {
  const [{ interstellarJobs }, { joinRegions }, record] = await Promise.all([
    import('../../engine/render/volume/scene/jobs'), import('../../makers/cosmos/galaxy/laws/nebulae'), known ? succeeded(known) : recordFor(jobs, ask)]);
  if (!record.ok) return record;
  const shares = await Promise.all(Array.from({ length: SHARES }, async (_, part) =>
    (await jobs.request<RegionShareResult>(interstellarJobs, 'region-share', { ...ask, share: { part, of: SHARES }, record: record.value } satisfies RegionShareAsk, reason)).result));
  const parts: (readonly (RegionShare | null)[])[] = [];
  for (const share of shares) { if (!share.ok) return share; parts.push(share.value); }
  return succeeded(parts[0]!.map((first, i) => first && joinRegions(parts.map(part => part[i]!))));
}

async function youngOf(jobs: Jobs, { seed, how, moment, address }: StarQuestion, finding: ReturnType<typeof queuedRecord>, reason: Errand): Promise<YoungStars> {
  const found = await finding;
  if (!found.ok) return found;
  const read = await attemptAsync(() => crewYoungStars(jobs, { seed, how, address, ticks: written(moment), revision: 0 }, found.value.record, reason), unavailable);
  return read.ok ? read.value : read;
}

async function recordFor(jobs: Jobs, { seed, how, address, ticks }: GalaxyRegionsAsk): Promise<Answer<GalaxyRecord | undefined>> {
  const { designOf } = await import('../../makers/cosmos/galaxy/laws/catalogue'), moment = read(ticks);
  if (designOf({ seed, how }, address)) return succeeded(undefined);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'interstellar clock', says: moment.error.message });
  const now = nowAt(how, moment.value, cosmologyIn(how));
  if (!now.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(now.error) });
  const found = await queuedRecord(stellarCatalogue({ seed, how }), jobs, { address, etaMpc: now.value.eta });
  return found.ok ? succeeded(found.value.record) : found;
}

export async function crewNear(jobs: Jobs, question: StarQuestion, ask: StarsNearAsk): Promise<Answer<readonly (readonly StarNear[])[]>> {
  const { seed, how, address, moment } = question, path = galaxyPath(question);
  if (!path.ok) return path;
  const young = crewYoungStars(jobs, { seed, how, address, ticks: written(moment), revision: 0 });
  const [made, regions] = await Promise.all([queuedDraw(stellarCatalogue(question), jobs, { address, etaMpc: path.value.now.eta }, false), young]);
  if (!made.ok) return made;
  if (!regions.ok) return regions;
  const read = await attemptAsync(() => jobs.request<Answer<(readonly StarNear[])[]>>(catalogueJobs, 'starsNear', { question, ask, draw: made.value, young: regions.value } satisfies NearAsk, 'screen'), unavailable);
  return read.ok ? read.value : read;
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
