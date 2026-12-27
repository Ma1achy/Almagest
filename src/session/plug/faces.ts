import { attemptAsync, broken, failed, type Result } from '../../core/result';
import type { Common } from '../../universe/common';
import type { FaceFault, FaceName, Faces, Take } from '../../universe/address/faces';
import type { Plug } from './contract';
import { circleFrom, giverOf, isOn } from './register';

export function facesFor(list: readonly Plug[], how?: Common) {
  const held = new Map<FaceName, Promise<Result<Faces[FaceName], FaceFault>>>();
  async function open<F extends FaceName>(face: F, giver: Plug): Promise<Result<Faces[F], FaceFault>> {
    const giving = giver.gives![face]!;
    const made = await attemptAsync(() => giving.open(takeFor(giver, giving.from ?? [])), (why): FaceFault => ({ kind: 'not-loaded', face, why: String(why) }));
    if (!made.ok) held.delete(face);
    return made;
  }
  async function find<F extends FaceName>(face: F, asker: string): Promise<Result<Faces[F], FaceFault>> {
    const giver = giverOf(list, face);
    if (!giver) return failed({ kind: 'not-in-yet', face, asker });
    if (how && !isOn(giver, how)) return failed({ kind: 'off', face, giver: giver.id });
    const path = circleFrom(list, face);
    if (path) return failed({ kind: 'circle', path });
    if (!held.has(face)) held.set(face, open(face, giver));
    return held.get(face) as Promise<Result<Faces[F], FaceFault>>;
  }
  const takeFor = (asker: Plug, allowed: readonly FaceName[] = asker.reads ?? []): Take => async face =>
    allowed.includes(face) ? find(face, asker.id) : broken(`${asker.id} names ${String(face)} among what it reads`);
  return takeFor;
}
