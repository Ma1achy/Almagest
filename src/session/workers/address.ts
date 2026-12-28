import { attempt, failed, type Result } from '../../core/result';
import { profileMs } from '../../core/tape/profile';
import { universeFrame } from '../../core/physics/frames/coordinates';
import type { Opening } from '../../engine/render/frame/choice';
import { isUniverse, USUAL_UNIVERSE } from '../../core/random/universe';
import { keyOf, openCatalogue, placeOf, webTileOf, type Sky } from '../../universe/catalogue';
import { HOME } from '../../universe/address/home';
import type { Common } from '../../universe/common';
import type { Address } from '../../universe/interface';
import { TODAY } from '../../universe/time/now';
import { firstGalaxy } from '../galaxy/start';
import { webCentreMpc } from '../flight/web';
import { galaxyIn } from '../galaxy/frame';
import { catalogueAddress } from '../galaxy/scene';

export interface Destination { at: string | null; seed: number; how?: Common }

function atGalaxy(sky: Sky, address: Address, start: number, root: ReturnType<typeof universeFrame>, galaxy: Extract<ReturnType<typeof galaxyIn>, { ok: true }>['value']) {
  const { record, params, frame } = galaxy;
  const key = webTileOf(address, record.galaxy.halo), near = { key, rows: sky.tileRows(key) };
  const opened: Opening = { address: keyOf(address), params, frames: { scene: frame, known: [frame] }, catalogueMs: { record: profileMs() - start } };
  return { opened, sky, root, near };
}
type OpeningFault = { kind: 'seed'; seed: number; message: string } | { kind: 'address'; at: string; message: string }
  | { kind: 'galaxy'; address: Address; cause: unknown; message: string } | import('../galaxy/start').StartFault;
export async function openAddress({ at, seed }: Destination): Promise<Result<ReturnType<typeof atGalaxy>, OpeningFault>> {
  const start = profileMs();
  if (!isUniverse(seed)) return failed({ kind: 'seed', seed, message: 'Enter a universe seed' });
  const sky = openCatalogue({ seed });
  let address: Address;
  if (at !== null) {
    const named = catalogueAddress(at);
    if (!named.ok) return failed({ kind: 'address', at, message: 'Choose a galaxy in the catalogue' });
    address = named.value;
  } else if (seed === USUAL_UNIVERSE) address = HOME;
  else {
    const found = await firstGalaxy('spiral', TODAY, wish => sky.pick(wish, placeOf(webCentreMpc)), () => false);
    if (!found.ok) return found;
    address = found.value;
  }
  const root = universeFrame(), found = galaxyIn(sky, root, address);
  if (!found.ok) return failed({ kind: 'galaxy', address, cause: found.error, message: 'Could not open this galaxy. ' + found.error.message });
  return attempt(() => atGalaxy(sky, address, start, root, found.value),
    cause => ({ kind: 'galaxy', address, cause, message: 'Could not open this galaxy. ' + String(cause) } as const));
}
