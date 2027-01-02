import { BoundedMap } from '../../core/memory/cache';
import { attemptAsync, broken, failed, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { Face, FaceFault, FaceName, Faces, Take, UniverseAsked } from '../../universe/address/faces';
import { heardBy } from '../../engine/run/fields/asks';
import type { Plug } from './contract';
import { designedFace } from '../worlds/design/face';
import { circleFrom, giverOf, isOn } from './register';

export function facesFor(list: readonly Plug[], universe: UniverseAsked, dated = false) {
  const listened = new Map<string, { readonly face: unknown; readonly told: Result<Face<unknown>, FaceFault> }>();
  const held = new Map<FaceName, Promise<Result<Faces[FaceName], FaceFault>>>();
  async function open<F extends FaceName>(face: F, giver: Plug): Promise<Result<Faces[F], FaceFault>> {
    const giving = giver.gives![face]!;
    const from = giving.from ?? [], take = takeFor(giver, from);
    const made = await attemptAsync(async () => {
      const opened = await giving.open(take, universe);
      return hearing(designedFace(face, opened, take) as Faces[F], from, giver.id);
    }, (why): FaceFault => ({ kind: 'not-loaded', face, why: String(why) }));
    if (!made.ok) held.delete(face);
    return made;
  }
  function hearing<F extends FaceName>(given: Faces[F], from: readonly FaceName[], asker: string): Faces[F] {
    const own = given as Face<unknown>;
    // source: worldFor holds four worlds per worker. Only the hands share dated answers, for they hear of no change.
    const readings = dated && new BoundedMap<string, ReturnType<typeof own.of>>(4);
    const heardFrom: Face<unknown> = {
      of: asked => {
        if (!readings) return own.of(asked);
        const key = JSON.stringify([asked.address, String(asked.moment)]);
        const reading = readings.getOrMake(key, () => own.of(asked).then(answer => {
          if (!answer.ok && readings.peek(key) === reading) readings.delete(key);
          return answer;
        }));
        return reading;
      },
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
    if (!held.has(face)) {
      const path = circleFrom(list, face);
      if (path) return failed({ kind: 'circle', path });
      held.set(face, open(face, giver));
    }
    return held.get(face) as Promise<Result<Faces[F], FaceFault>>;
  }
  async function takenBy<F extends FaceName>(asker: string, face: F): Promise<Result<Faces[F], FaceFault>> {
    const found = await find(face, asker);
    if (!found.ok) return heardBy(asker, face, found) as Result<Faces[F], FaceFault>;
    const key = asker + ' ' + face, had = listened.get(key);
    if (had?.face === found.value) return had.told as Result<Faces[F], FaceFault>;
    const told = heardBy(asker, face, found as Result<Face<unknown>, FaceFault>);
    listened.set(key, { face: found.value, told });
    return told as Result<Faces[F], FaceFault>;
  }
  const takeFor = (asker: Plug, allowed: readonly FaceName[] = asker.reads ?? []): Take => async face =>
    allowed.includes(face) ? takenBy(asker.id, face) : broken(`${asker.id} names ${String(face)} among what it reads`);
  return takeFor;
}
