import { attemptAsync, broken, failed, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { Face, FaceFault, FaceName, Faces, Take, UniverseAsked } from '../../universe/address/faces';
import type { Plug } from './contract';
import { circleFrom, giverOf, isOn } from './register';

export function facesFor(list: readonly Plug[], universe: UniverseAsked) {
  const held = new Map<FaceName, Promise<Result<Faces[FaceName], FaceFault>>>();
  async function open<F extends FaceName>(face: F, giver: Plug): Promise<Result<Faces[F], FaceFault>> {
    const giving = giver.gives![face]!;
    const from = giving.from ?? [], made = await attemptAsync(async () => hearing(await giving.open(takeFor(giver, from), universe), from, giver.id), (why): FaceFault => ({ kind: 'not-loaded', face, why: String(why) }));
    if (!made.ok) held.delete(face);
    return made;
  }
  function hearing<F extends FaceName>(given: Faces[F], from: readonly FaceName[], asker: string): Faces[F] {
    const own = given as Face<unknown>, heardFrom: Face<unknown> = {
      of: asked => own.of(asked),
      moved: hear => {
        const stops: (() => void)[] = [];
        let listening = true;
        const listen = (face: Face<unknown>) => { const stop = face.moved?.(hear); if (stop) stops.push(stop); };
        listen(own);
        for (const face of from) heard(find(face, asker).then(told => { if (told.ok && listening) listen(told.value); }), 'Word of a change to ' + face);
        return () => { listening = false; for (const stop of stops) stop(); };
      },
    };
    return heardFrom as Faces[F];
  }
  async function find<F extends FaceName>(face: F, asker: string): Promise<Result<Faces[F], FaceFault>> {
    const giver = giverOf(list, face);
    if (!giver) return failed({ kind: 'not-in-yet', face, asker });
    if (!isOn(giver, universe.how)) return failed({ kind: 'off', face, giver: giver.id });
    const path = circleFrom(list, face);
    if (path) return failed({ kind: 'circle', path });
    if (!held.has(face)) held.set(face, open(face, giver));
    return held.get(face) as Promise<Result<Faces[F], FaceFault>>;
  }
  const takeFor = (asker: Plug, allowed: readonly FaceName[] = asker.reads ?? []): Take => async face =>
    allowed.includes(face) ? find(face, asker.id) : broken(`${asker.id} names ${String(face)} among what it reads`);
  return takeFor;
}
