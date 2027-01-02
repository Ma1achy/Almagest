import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import type { Jobs } from '../../engine/run/jobs/queue';
import { catalogueKey } from '../../universe/catalogue/key';
import { keyOf, webTileOf } from '../../universe/catalogue';
import type { Address, LatticeCell, Place, RecordFault, Wish } from '../../universe/interface';
import { TODAY, type Now } from '../../universe/time/now';
import type { Opening } from '../../engine/render/frame/choice';
import { profileMs } from '../../core/tape/profile';
import { noteFault } from '../../core/workers/spawn';
import { firstGalaxy, type Start, type StartFault } from '../galaxy/start';
import { catalogueAddress } from '../../universe/catalogue/address';
import { catalogueJobs, type CatalogueAsk, type GalaxyAnswer, type PickAnswer } from './catalogue-plan';
import type { OpeningPlace } from './address';

interface Started { opened: Opening; tile: LatticeCell; emissionEtaMpc: number }

export interface Sought { start: Start; now: Now; centre: Place }
export function seekGalaxy(jobs: Jobs, catalogue: CatalogueAsk, { start, now, centre }: Sought, reason: 'frame' | 'screen') {
  return firstGalaxy(start, now, async (wish: Wish): Promise<Result<Address, StartFault>> => {
    const answer = await jobs.request<PickAnswer>(catalogueJobs, 'pick', { ...catalogue, wish, centre }, reason);
    if (answer.ok) return answer;
    if (answer.error.kind === 'no match') return failed(answer.error);
    return failed({ kind: 'catalogue', message: answer.error.message, cause: answer.error });
  }, () => false);
}

export async function rememberedGalaxy(jobs: Jobs, catalogue: CatalogueAsk, { start, now = TODAY, centre }: Omit<Sought, 'now'> & Partial<Pick<Sought, 'now'>>): Promise<Result<Address, StartFault>> {
  const key = JSON.stringify(['galaxy near', catalogueKey(catalogue.seed, catalogue.causes), start, now.eta, centre]);
  const saved = await jobs.shelf?.take(key) as { address?: unknown } | undefined;
  const named = typeof saved?.address === 'string' ? catalogueAddress(saved.address) : undefined;
  if (named?.ok) return succeeded(named.value);
  const found = await seekGalaxy(jobs, catalogue, { start, now, centre }, 'screen');
  if (found.ok) jobs.shelf?.give(key, { address: keyOf(found.value) });
  return found;
}

export async function initialGalaxy(jobs: Jobs, catalogue: CatalogueAsk, { address, now, observer, centre, starting }: OpeningPlace, prepare?: (address: string) => void): Promise<Result<Started, RecordFault | StartFault>> {
  const began = profileMs();
  const open = (address: Address) => {
    prepare?.(keyOf(address));
    return attemptAsync(() => jobs.request<GalaxyAnswer>(catalogueJobs, 'record',
      { ...catalogue, address, now: { eta: now.eta }, observer }, 'frame'), (cause): RecordFault =>
      ({ kind: 'record', address, why: String(cause), message: 'Could not open the galaxy record. ' + String(cause) }))
      .then(answer => answer.ok ? answer.value : answer);
  };
  const key = JSON.stringify(['opening galaxy', catalogueKey(catalogue.seed, catalogue.causes), starting, now.eta]);
  const saved = address ? undefined : await jobs.shelf?.take(key) as { address?: unknown } | undefined;
  const named = typeof saved?.address === 'string' ? catalogueAddress(saved.address) : undefined;
  let found = address ? await open(address) : named?.ok ? await open(named.value) : undefined;
  if (!address && found && !found.ok) noteFault('Could not open the remembered galaxy', found.error.message);
  if (!address && !found?.ok) {
    const picked = await seekGalaxy(jobs, catalogue, { start: starting, now, centre }, 'frame');
    if (!picked.ok) return picked;
    found = await open(picked.value);
    if (found.ok) jobs.shelf?.give(key, { address: keyOf(picked.value) });
  }
  if (!found) return failed({ kind: 'catalogue', message: 'Could not choose the opening galaxy', cause: named } as const);
  if (!found.ok) return found;
  const { record, params, frame } = found.value;
  const opened: Opening = { address: keyOf(record.address), params, frames: { scene: frame, known: [frame] }, catalogueMs: { record: profileMs() - began } };
  return { ok: true, value: { opened, tile: webTileOf(record.address, record.galaxy.halo), emissionEtaMpc: record.eta } } as const;
}
