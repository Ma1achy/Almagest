import { scale, unit } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { holds, placeKey, placeParts, type PlaceKey } from '../../../universe/address/place-key';
import { tileLineage, validLampTile } from '../../../makers/shared/light/tree';
import type { CandidateLightSource, EchoReflector } from '../../../makers/shared/light/sources/records';
import { surfaceLight, type LightPatch } from './surface';

export function patchLamp({ spot, figureRadiusM, normal, record }: LightPatch) {
  const positionAt = scale(unit(spot.direction), figureRadiusM + spot.heightM!);
  const emitter = { id: record.address, address: record, positionAt, emittingRadiusM: Math.sqrt(record.areaM2 / Math.PI), surfaceNormal: normal };
  return { emitter, reflector: { ...emitter, crossSectionAreaM2: record.areaM2 } };
}

interface Patches {
  candidates: CandidateLightSource[];
  reflectors: EchoReflector[];
}

export async function patchLamps(take: Take, world: PlaceAsked, keys: readonly PlaceKey[]): Promise<Answer<Patches>> {
  const candidates: CandidateLightSource[] = [], reflectors: EchoReflector[] = [];
  const selected = new Set(keys);
  for (const address of [...selected].sort()) {
    const parts = placeParts(address);
    if (!parts.ok || !holds(world.address, address) || !parts.value.ground || !validLampTile(parts.value.ground) || placeKey(parts.value) !== address)
      return failed({ kind: 'outside-law', law: 'Light', says: 'Give canonical ground tile addresses on the receiving body.' });
    const { ground, thing } = parts.value;
    if (thing && thing !== 'canopy') return failed({ kind: 'part-not-in-yet', what: 'lamp at ' + address });
    for (const tile of tileLineage(ground)) {
      if (tile.level < ground.level && selected.has(placeKey({ ...parts.value, ground: tile })))
        return failed({ kind: 'outside-law', law: 'Light', says: 'Choose disjoint tiles for each layer so the same area only emits once.' });
    }
    const patch = await surfaceLight(take, world, ground, address, !!thing);
    if (!patch.ok) return patch;
    const { emitter, reflector } = patchLamp(patch.value);
    candidates.push(emitter);
    reflectors.push(reflector);
  }
  return succeeded({ candidates, reflectors });
}
