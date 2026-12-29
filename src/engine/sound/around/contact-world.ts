import { dot, len, scale, sub, unit } from '../../../core/math/vec';
import { BoundedMap } from '../../../core/memory/cache';
import type { MaterialRow } from '../../../core/physics/matter/types';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { AS_IT_LIES, solidOf } from '../../simulate/matter/surface/solid';
import type { LayeredMedium } from '../medium';
import { localMedium } from '../local-medium';
import { surfaceOf, type Surface } from '../room/surface';
import { standingFrame } from '../room';
import type { SoundWorld, RayHit } from '../world';
import type { Around } from './here';
import type { Substances } from '../../../session/substances/gives';

// source: PRIOR: a ray of sound is followed no farther than this, and past it the way is open.
const MOST_RAY_M = 200;

export function matterAt(substances: Answer<Substances>, heightM: number, atM: Vec3, stuffId: string, stuff?: MaterialRow | string): Answer<{ readonly row: MaterialRow; readonly wet: number }> {
  if (typeof stuff === 'object') return succeeded({ row: stuff, wet: 0 });
  if (!substances.ok) return substances;
  const named = substances.value.material(stuffId);
  if (named.ok) return succeeded({ row: named.value, wet: 0 });
  const under = substances.value.at({ direction: unit(atM), heightM, cellM: 1 });
  return under.ok ? succeeded({ row: under.value.recipe, wet: under.value.wet }) : under;
}

export function contactWorld(here: Around): SoundWorld {
  const { contact, radiusM } = here, untold = new Set<string>();
  const known = new BoundedMap<string, Surface | null>(512), media = new BoundedMap<string, LayeredMedium | null>(512);

  const surface = (what: string, atM: Vec3, stuffId: string, stuff?: MaterialRow | string): Surface | undefined => {
    const made = matterAt(here.substances, len(atM) - radiusM, atM, stuffId, stuff), key = made.ok ? JSON.stringify(made.value) : `${what} ${stuffId}`;
    const had = known.get(key);
    if (had !== undefined) return had ?? undefined;
    const solid = made.ok ? surfaceOf(solidOf(made.value.row, { ...AS_IT_LIES, wet: made.value.wet })) : null;
    if (!solid) untold.add(what);
    known.set(key, solid);
    return solid ?? undefined;
  };

  return {
    frame: standingFrame(here.address), untold,
    medium(atM) {
      const at: Vec3 = [atM[0], atM[1], atM[2]], key = at.map(x => Math.round(x)).join(), had = media.get(key);
      if (had !== undefined) return had;
      const found = localMedium(here.waters, here.weather, { direction: unit(at), heightM: len(at) - radiusM, cellM: 1 });
      if (!found.ok) untold.add('the air or water there');
      const medium = found.ok ? found.value : null;
      media.set(key, medium);
      return medium;
    },
    ray(originM, dir, maxDistanceM, coarsenessM = 0.25): RayHit | null {
      if (!contact.ok) return null;
      const from: Vec3 = [originM[0], originM[1], originM[2]], way = unit([dir[0], dir[1], dir[2]] as Vec3), reachM = Math.min(MOST_RAY_M, maxDistanceM);
      if (!(reachM > coarsenessM * 0.01)) return null;
      const hit = contact.value.sweep(from, scale(way, reachM), 0);
      if (!hit.ok) { untold.add(hit.error.kind); return null; }
      if (!hit.value) return null;
      const { atM, normal, what, stuffId, stuff } = hit.value, distanceM = len(sub(atM, from));
      const facing: Vec3 = dot(normal, way) <= 0 ? normal : scale(normal, -1);
      return { distanceM, at: atM, normal: facing, what, surface: surface(what, atM, stuffId, stuff) };
    },
  };
}
