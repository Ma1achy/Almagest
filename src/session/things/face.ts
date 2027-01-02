import { failed, succeeded, type Result } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import type { ThingGround, Things } from '../../engine/run/things/gives';
import type { AnyKind } from '../../engine/run/things/kind';
import type { GroundMeasurements } from '../../kinds/land/planet/land/ground/face';
import { addressKey } from '../../names/change/address';
import { registeredField } from '../../names/change/record';
import type { AnswerFault, Face, Take } from '../../universe/address/faces';
import { holds, placeKey, placeParts } from '../../universe/address/place-key';
import { placedThings } from './placed';

const hasThingGround = <T extends object>(land: T): land is T & ThingGround =>
  'thingGround' in land && typeof land.thingGround === 'object' && land.thingGround !== null;

export async function openThings(take: Take, kinds: readonly AnyKind[]): Promise<Face<Things>> {
  return { async of(asked): Promise<Result<Things, AnswerFault>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for placed things' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body }), place = { ...asked, address };
    const land = await atPlace(take, 'ground', place);
    if (!land.ok) return land;
    if (!hasThingGround(land.value)) return failed({ kind: 'part-not-in-yet', what: 'ground recipes for placed things' });
    if (!('reliefAt' in land.value) || typeof land.value.reliefAt !== 'function') {
      return failed({ kind: 'part-not-in-yet', what: 'measured terrain height for placing things' });
    }
    const changes = await atPlace(take, 'changes', place);
    if (!changes.ok) return changes;
    const removed = new Set<string>();
    const missing: string[] = [];
    const seenMissing = new Set<string>();
    for (const change of changes.value.placements ?? changes.value.records) {
      if (!change.address.thing || BigInt(change.since) > asked.moment) continue;
      const target = addressKey(change.address);
      if (!holds(asked.address, target)) continue;
      if (change.op === 'remove') {
        removed.add(target);
        continue;
      }
      if (change.op === 'set' && registeredField(change.field)) continue;
      const note = `placement edit at ${target}`;
      if (asked.address === target) return failed({ kind: 'part-not-in-yet', what: note });
      if (!seenMissing.has(note)) {
        seenMissing.add(note);
        missing.push(note);
      }
    }
    const ground = land.value as typeof land.value & Pick<GroundMeasurements, 'reliefAt'>;
    return succeeded({
      ...placedThings(ground.thingGround, kinds, parts.value, asked.moment, removed, spot => ground.reliefAt(spot)),
      ground,
      ...(missing.length ? { missing } : {}),
    });
  } };
}
