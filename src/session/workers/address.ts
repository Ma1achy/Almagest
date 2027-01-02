import { catalogueOf } from '../../universe/catalogue/shared';
import { catalogueTile } from '../../engine/simulate/web/work';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import { profileMs } from '../../core/tape/profile';
import { universeFrame } from '../../core/physics/frames/coordinates';
import type { Opening } from '../../engine/render/frame/choice';
import { isUniverse, USUAL_UNIVERSE } from '../../core/random/universe';
import { keyOf, placeOf, webTileOf, type Sky } from '../../universe/catalogue';
import type { CatalogueCauses } from '../../universe/catalogue/cosmology';
import { HOME } from '../../universe/address/home';
import { NONE, type Common } from '../../universe/common';
import { catalogueCauses, recipeNow } from '../web/recipe';
import type { Address, Place } from '../../universe/interface';
import type { WebRequest } from '../../universe/web/gives';
import type { Moment } from '../../universe/time/clock';
import { TODAY, type Now } from '../../universe/time/now';
import { timeLimitWords, type DarkTime } from '../../universe/time/limit-words';
import { firstGalaxy, type Start } from '../galaxy/start';
import { webCentreMpc } from '../flight/web';
import { galaxyIn } from '../galaxy/frame';
import { catalogueAddress } from '../../universe/catalogue/address';
import { visitEpoch } from '../web/visit-clock';

export interface Destination extends Pick<WebRequest, 'mode' | 'stoppedAt'> { at: string | null; seed: number; how?: Common; start?: Start; time?: Moment; readonly goal?: string }

function atGalaxy(sky: Sky, address: Address, start: number, root: ReturnType<typeof universeFrame>, now: Now, galaxy: Extract<ReturnType<typeof galaxyIn>, { ok: true }>['value']) {
  const { record, params, frame } = galaxy;
  const key = webTileOf(address, record.galaxy.halo);
  const tile = catalogueTile(sky, key, now);
  if (!tile.ok) return tile;
  const near = { key, ...tile.value };
  const opened: Opening = { address: keyOf(address), params, frames: { scene: frame, known: [frame] }, catalogueMs: { record: profileMs() - start } };
  return succeeded({ opened, sky, root, near, now, emissionEtaMpc: record.eta });
}
export type OpeningFault = import('../../universe/rows').CellFault | { kind: 'seed'; seed: number; message: string } | { kind: 'address'; at: string; message: string }
  | { kind: 'galaxy'; address: Address; cause: unknown; message: string } | { kind: 'stopped-eye'; message: string }
  | (DarkTime & { message: string }) | import('../galaxy/start').StartFault;
export interface OpeningPlace {
  now: Now;
  causes?: CatalogueCauses;
  centre: Place;
  address?: Address;
  observer?: Place;
  starting: Start;
}
export function openingAt({ at, seed, start: starting = 'spiral', how = NONE, time = 0n, mode, stoppedAt }: Destination): Result<OpeningPlace, OpeningFault> {
  if (!isUniverse(seed)) return failed({ kind: 'seed', seed, message: 'Enter a universe seed' } as const);
  const eye = visitEpoch({ mode, stoppedAt }, time);
  if (!eye.ok) return eye;
  const epoch = recipeNow(how, eye.value.moment);
  if (!epoch.ok) return failed({ ...epoch.error, message: timeLimitWords(epoch.error) });
  const now = epoch.value, causes = catalogueCauses(how);
  let address: Address | undefined;
  if (at !== null) {
    const named = catalogueAddress(at);
    if (!named.ok) return failed({ kind: 'address', at, message: 'Choose a galaxy in the catalogue' } as const);
    address = named.value;
  } else if (seed === USUAL_UNIVERSE && starting === 'spiral' && now === TODAY && !causes) address = HOME;
  return succeeded({ now, causes, centre: placeOf(webCentreMpc), address, observer: eye.value.stopped, starting });
}

export async function openAddress(data: Destination): Promise<Result<Extract<ReturnType<typeof atGalaxy>, { ok: true }>['value'], OpeningFault>> {
  const start = profileMs(), visit = openingAt(data);
  if (!visit.ok) return visit;
  const { now, causes, centre, starting, observer } = visit.value, sky = catalogueOf(data.seed, causes);
  let { address } = visit.value;
  if (!address) {
    const found = await firstGalaxy(starting, now, wish => sky.pick(wish, centre), () => false);
    if (!found.ok) return found;
    address = found.value;
  }
  const root = universeFrame(), found = galaxyIn(sky, root, address, now, observer, data.how);
  if (!found.ok) return failed({ kind: 'galaxy', address, cause: found.error, message: 'Could not open this galaxy. ' + found.error.message });
  const opened = attempt(() => atGalaxy(sky, address, start, root, now, found.value),
    cause => ({ kind: 'galaxy', address, cause, message: 'Could not open this galaxy. ' + String(cause) } as const));
  return opened.ok ? opened.value : opened;
}
