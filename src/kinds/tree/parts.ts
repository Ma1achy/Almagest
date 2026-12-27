import type { V3 } from '../../core/matter/types';
import type { PieceGroup } from '../../engine/kind';
import { dimensions, stubM } from '../../makers/flora/growth/grow';
import { formOf, nameOf, speciesOf, placeOf, type FormKey } from './form';
export interface Part { number: number }

const WOOD = 0, LEAVES = 1, CROWN = 2;
/** What all trees of one form have in common, once a thread: a message between threads then carries it once too. */
interface Common { form: FormKey; pieces: Part[]; groups: PieceGroup[]; reachM: number; crown: V3; thickM: number }
const shared = new Map<string, Common>();
export function partsOf(key: FormKey): Common {
  const name = nameOf(key), had = shared.get(name);
  if (had) return had;
  // Dead trees and logs bear nothing: as high as what is left of them.
  const f = formOf(key), top = f.K.P.reduce((a, p, i) => f.K.r[i]! > 0 ? Math.max(a, p[2] + f.K.r[i]!) : a, 0.01), all = { at: [0, 0, 0] as const, reachM: f.reachM * 1.02, count: 1 }, made: Common = {
    form: key, reachM: f.reachM, crown: f.bunches.length ? [f.K.R, f.K.base, f.K.H] : [0, 0.95 * top, top], thickM: f.K.D / 2,
    pieces: [{ number: 0 }, ...f.bunches.map((_, number) => ({ number })), { number: 0 }],
    groups: [{ ...all, mesh: WOOD }, ...f.bunches.map(b => ({ count: 1, at: b.at, reachM: b.reachM * 1.02, mesh: LEAVES })), { ...all, mesh: CROWN }],
  };
  shared.set(name, made);
  return made;
}

const whole = new WeakMap<ReturnType<typeof speciesOf>, Map<string, Common>>();
export function wholeOf(form: FormKey): Common {
  const species = speciesOf(form.species);
  let forms = whole.get(species);
  if (!forms) whole.set(species, forms = new Map());
  const name = nameOf(form), had = forms.get(name);
  if (had) return had;
  const K = dimensions(species, placeOf(form));
  // A dead one bears nothing, and its top has broken off.
  const dead = form.as?.snag && stubM(placeOf(form), K), high = dead || K.H;
  const reachM = Math.hypot(high, K.R, K.D), all = { at: [0, 0, 0] as const, reachM: reachM * 1.02, count: 1 };
  const made: Common = {
    form, reachM, crown: dead ? [0, 0.95 * dead, dead] : [K.R, K.base, K.H], thickM: K.D / 2,
    pieces: [{ number: 0 }, { number: 0 }],
    groups: [{ ...all, mesh: WOOD }, { ...all, count: 0, mesh: LEAVES }, { ...all, mesh: CROWN }],
  };
  forms.set(name, made);
  return made;
}
