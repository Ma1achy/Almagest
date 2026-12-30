import { magnitude, sub, type Vector3 } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import { readStar } from '../../../search/distance/service';
import type { StarPlace } from '../../../universe/address';
import type { Answer } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { drifterAtCell, drifterCellOf } from '../../../universe/births/drifters';
import { ageMyrAtMoment, birthMomentOf } from '../../../universe/births/history';
import type { DrifterWorldRecord } from '../../../universe/births/types';
import { catalogueAddress } from '../../../universe/catalogue/address';
import type { Common } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import { CLIPMAP_DEPTH } from '../../../universe/web/clipmap';
import { vtCellSize } from '../../../universe/web/lattice';

// source: the slots of universe/births/drifters.ts; the three finest cells round a star hold its nearest wanderers
const SLOTS = 1024, FINEST = 3;

export interface Wanderer { readonly world: DrifterWorldRecord; readonly address: string; readonly distancePc: number }

export function wandererAt(seed: number, address: string, moment: Moment): Answer<DrifterWorldRecord> {
  const absent = failed({ kind: 'nothing-there', address, what: 'a free world' } as const);
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star) return absent;
  const galaxy = catalogueAddress(parts.value.galaxy);
  if (!galaxy.ok) return absent;
  const found = drifterAtCell(seed, galaxy.value, parts.value.star);
  if (!found.ok || ageMyrAtMoment(birthMomentOf(found.value.ageGyr), moment) < 0) return absent;
  return succeeded(found.value);
}

export async function wanderersNear(seed: number, how: Common, star: string, moment: Moment): Promise<Answer<readonly Wanderer[]>> {
  const parts = placeParts(star);
  const absent = failed({ kind: 'nothing-there', address: star, what: 'a star to look round' } as const);
  if (!parts.ok || !parts.value.star) return absent;
  const galaxyKey = parts.value.galaxy, galaxy = catalogueAddress(galaxyKey);
  if (!galaxy.ok) return absent;
  const read = await readStar({ seed, how, address: placeKey({ galaxy: galaxyKey, star: parts.value.star }), moment });
  if (!read.ok) return read;
  const { unitPc, star: { at } } = read.value;
  const out: Wanderer[] = [];
  for (let level = CLIPMAP_DEPTH; level > CLIPMAP_DEPTH - FINEST; level--) {
    const [x, y, z] = at.map(v => Math.floor(v / vtCellSize(level))) as Vector3;
    const base: StarPlace = [level, x, y, z, 0];
    for (let slot = 0; slot < SLOTS; slot++) {
      const address = placeKey({ galaxy: galaxyKey, star: drifterCellOf(base, slot) });
      const world = wandererAt(seed, address, moment);
      if (world.ok) out.push({ world: world.value, address, distancePc: magnitude(sub(world.value.atGalaxyUnits, at)) * unitPc });
    }
  }
  return succeeded(out.sort((a, b) => a.distancePc - b.distancePc));
}
