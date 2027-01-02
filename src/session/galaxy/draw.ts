import { catalogueJobs, type CatalogueAsk, type GalaxyAnswer, type PastAsk } from '../workers/catalogue-plan';
import type { StarQuestion } from '../../search/distance/addressed';
import { readCatalogueRecord, readGalaxyAge, type CatalogueAgeAsk, type CatalogueRecordAsk } from '../../universe/catalogue/read';
import { catalogueKey } from '../../universe/catalogue/key';
import { attempt, attemptAsync, failed, succeeded, unhandled } from '../../core/result';
import { galaxyJobs, type FirstStars, type GalaxyAsk, type GalaxyMade } from '../../engine/render/web/galaxy-work';
import type { Jobs } from '../../engine/run/jobs/queue';
import { inNameOf, type Errand } from '../../engine/run/jobs/priority';
import type { StellarDraw } from '../../search/distance/stellar-index';
import { catalogueAddress } from '../../universe/catalogue/address';
import { type Sky, keyOf } from '../../universe/catalogue';
import { drawnSeed } from '../../universe/address';
import type { Planet } from '../../makers/land/planet-sites/living/record';
import type { Charter, Globe } from '../../makers/land/planet-sites/living/globe';
import type { Crust } from '../../makers/land/planet-sites/living/crust';
import type { WorldClimate } from '../../makers/land/climate';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import type { Answer } from '../../universe/address/faces';
import type { GalaxyRecord } from '../../universe/interface';
import { galaxyScene } from './scene';

export interface DrawRequest { address: string; etaMpc: number }
export interface GalaxyDraw extends StellarDraw { record: GalaxyRecord }
export interface WorldRequest { planet: Planet; radiusM: number }
export interface WorldParts { globe: Globe; charter: Charter; crust: Crust; 'dry-climate': WorldClimate }
export type WorldPart = { readonly of?: string } & { [P in keyof WorldParts]: { part: P } }[keyof WorldParts] & WorldRequest & { land?: Land };
export interface DrawMessage { draw: DrawRequest | 'hosts' | { star: StarQuestion } | { past: PastAsk } | { world: WorldPart } | { record: CatalogueRecordAsk } | { age: CatalogueAgeAsk }; port: MessagePort }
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

async function drawRecord(jobs: Jobs, key: string, record: GalaxyRecord, params: GalaxyAsk['params'], preview = true, reason: Errand = 'screen'): Promise<Answer<GalaxyDraw>> {
  const ask: GalaxyAsk = { address: keyOf(record.address), epoch: key + '@' + record.eta, params };
  if (preview) {
    const first = await attemptAsync(() => jobs.request<FirstStars>(galaxyJobs, 'first', ask, reason), unavailable);
    if (!first.ok) return first;
  }
  const made = await attemptAsync(() => jobs.request<GalaxyMade>(galaxyJobs, 'made', ask, reason), unavailable);
  if (!made.ok) return made;
  const { data, bright } = made.value;
  return succeeded({ record, ctx: data.structureCtx, light: data.resolvedStarLum1e6LsunR, bright });
}

export async function sendDraw(catalogue: CatalogueAsk, jobs: Jobs, { draw, port }: DrawMessage) {
  const reply = draw === 'hosts'
    ? await attemptAsync(() => jobs.request<ArrayBuffer>(catalogueJobs, 'savedHosts', catalogue, 'screen'), unavailable)
    : 'star' in draw ? await sendStar(jobs, draw.star)
    : 'past' in draw ? await sendPast(jobs, draw.past)
    : 'world' in draw ? await sendWorld(jobs, draw.world)
    : 'record' in draw ? succeeded(await readCatalogueRecord(draw.record))
    : 'age' in draw ? succeeded(await readGalaxyAge(draw.age))
    : await queuedDraw(catalogue, jobs, draw);
  const sent = attempt(() => port.postMessage(reply, reply.ok && reply.value instanceof ArrayBuffer ? [reply.value] : []), unavailable);
  if (!sent.ok) port.postMessage(sent);
  port.close();
}

async function sendWorld(jobs: Jobs, { part, planet, radiusM, land, of }: WorldPart) {
  const errand = inNameOf(of, 'screen');
  return attemptAsync(async () => {
    const { charterOf, terrainOf, crustAsked, dryClimateOf } = await import('../../kinds/land/planet/requests');
    switch (part) {
      case 'charter': return charterOf(jobs, planet, radiusM, errand);
      case 'crust': return crustAsked(jobs, planet, radiusM, errand);
      case 'dry-climate': return dryClimateOf(jobs, { land: land!, radiusM, planet }, errand);
      case 'globe': return terrainOf(jobs, planet, radiusM, errand);
      default: return unhandled(part);
    }
  },
    why => ({ kind: 'not-loaded', face: 'climate', why: String(why) } as const));
}

async function sendStar(jobs: Jobs, question: StarQuestion) {
  const reader = await attemptAsync(() => import('../workers/stars'), unavailable);
  return reader.ok ? reader.value.crewStar(jobs, question) : reader;
}

async function sendPast(jobs: Jobs, asked: PastAsk) {
  const reader = await attemptAsync(() => import('../ages/past'), unavailable);
  return reader.ok ? reader.value.pastSoon(jobs, asked) : reader;
}

export function galaxyWorkKey({ seed, causes, how }: CatalogueAsk) {
  const key = catalogueKey(seed, causes);
  return how?.systems ? JSON.stringify([key, how.systems]) : key;
}

export async function queuedDraw(catalogue: CatalogueAsk, jobs: Jobs, request: DrawRequest, preview = true, reason: Errand = 'screen'): Promise<Answer<GalaxyDraw>> {
  const found = await queuedRecord(catalogue, jobs, request, reason);
  if (!found.ok) return found;
  return drawRecord(jobs, galaxyWorkKey(catalogue), found.value.record, found.value.params, preview, reason);
}

type FoundGalaxy = Extract<GalaxyAnswer, { ok: true }>['value'];

export async function queuedRecord(catalogue: CatalogueAsk, jobs: Jobs, { address, etaMpc }: DrawRequest, reason: Errand = 'screen'): Promise<Answer<FoundGalaxy>> {
  const home = catalogueAddress(address);
  if (!home.ok) return failed({ kind: 'nothing-there', address, what: 'catalogue galaxy' });
  const answer = await attemptAsync(() => jobs.request<GalaxyAnswer>(catalogueJobs, 'record',
    { ...catalogue, address: home.value, now: { eta: etaMpc } }, reason), unavailable);
  if (!answer.ok) return answer;
  const found = answer.value;
  if (!found.ok) return failed({ kind: 'nothing-there', address, what: found.error.message });
  return found;
}
