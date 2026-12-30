import { catalogueJobs, type CatalogueAsk, type GalaxyAnswer } from '../workers/catalogue-plan';
import { catalogueKey } from '../../universe/catalogue';
import { attempt, attemptAsync, failed, succeeded } from '../../core/result';
import { galaxyJobs, type FirstStars, type GalaxyAsk, type GalaxyMade } from '../../engine/render/web/galaxy-work';
import type { Jobs } from '../../engine/run/jobs/queue';
import type { StellarDraw } from '../../search/distance/stellar-index';
import { catalogueAddress } from '../../universe/catalogue/address';
import { type Sky, keyOf } from '../../universe/catalogue';
import { drawnSeed } from '../../universe/address';
import type { Answer } from '../../universe/address/faces';
import type { GalaxyRecord } from '../../universe/interface';
import { galaxyScene } from './scene';

export interface DrawRequest { address: string; etaMpc: number }
export interface GalaxyDraw extends StellarDraw { record: GalaxyRecord }
export interface DrawMessage { draw: DrawRequest | 'hosts'; port: MessagePort }
const unavailable = (cause: unknown) => ({ kind: 'not-loaded' as const, face: 'star-tree', why: String(cause) });

export async function galaxyDraw(sky: Sky, jobs: Jobs, { address, etaMpc }: DrawRequest): Promise<Answer<GalaxyDraw>> {
  const home = catalogueAddress(address);
  if (!home.ok) return failed({ kind: 'nothing-there', address, what: 'catalogue galaxy' });
  const found = sky.recordNow(home.value, etaMpc);
  if (!found.ok) return failed({ kind: 'nothing-there', address, what: found.error.message });
  const record = found.value;
  const params = galaxyScene(record.galaxy, drawnSeed(sky.web.seed, record.address), undefined, record.eta, sky.law);
  return drawRecord(jobs, sky.key, record, params);
}

async function drawRecord(jobs: Jobs, key: string, record: GalaxyRecord, params: GalaxyAsk['params']): Promise<Answer<GalaxyDraw>> {
  const ask: GalaxyAsk = { address: keyOf(record.address), epoch: key + '@' + record.eta, params };
  const first = await attemptAsync(() => jobs.request<FirstStars>(galaxyJobs, 'first', ask, 'going'), unavailable);
  if (!first.ok) return first;
  const made = await attemptAsync(() => jobs.request<GalaxyMade>(galaxyJobs, 'made', ask, 'going'), unavailable);
  if (!made.ok) return made;
  const { data, bright } = made.value;
  return succeeded({ record, ctx: data.structureCtx, light: data.resolvedStarLum1e6LsunR, bright });
}

export async function sendDraw(catalogue: CatalogueAsk, jobs: Jobs, { draw, port }: DrawMessage) {
  const reply = draw === 'hosts'
    ? await attemptAsync(() => jobs.request<ArrayBuffer>(catalogueJobs, 'savedHosts', catalogue, 'chosen'), unavailable)
    : await queuedDraw(catalogue, jobs, draw);
  const sent = attempt(() => port.postMessage(reply, reply.ok && reply.value instanceof ArrayBuffer ? [reply.value] : []), unavailable);
  if (!sent.ok) port.postMessage(sent);
  port.close();
}

async function queuedDraw(catalogue: CatalogueAsk, jobs: Jobs, { address, etaMpc }: DrawRequest): Promise<Answer<GalaxyDraw>> {
  const home = catalogueAddress(address);
  if (!home.ok) return failed({ kind: 'nothing-there', address, what: 'catalogue galaxy' });
  const answer = await attemptAsync(() => jobs.request<GalaxyAnswer>(catalogueJobs, 'record',
    { ...catalogue, address: home.value, now: { eta: etaMpc } }, 'screen'), unavailable);
  if (!answer.ok) return answer;
  const found = answer.value;
  if (!found.ok) return failed({ kind: 'nothing-there', address, what: found.error.message });
  return drawRecord(jobs, [catalogueKey(catalogue.seed, catalogue.causes), JSON.stringify(catalogue.how?.systems ?? {})].join(), found.value.record, found.value.params);
}
