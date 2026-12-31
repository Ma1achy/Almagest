import { each } from '../../../../core/math/geometry/components';
import type { Vector3 } from '../../../../core/physics/matter/types';
import type { PieceGroup } from '../../../../makers/shared/records/things';
import { dimensions, stubM } from '../../../../makers/life/flora/growth/grow';
import { formOf, nameOf, placedSpecies, placeOf, type FormKey } from './form';
export interface Part { number: number }

const WOOD = 0, LEAVES = 1, CROWN = 2;
interface Common { form: FormKey; pieces: Part[]; groups: PieceGroup[]; reachM: number; crown: Vector3; thickM: number }
function ballOf(balls: readonly { at: Readonly<Vector3>; reachM: number }[]): { at: Vector3; reachM: number } | undefined {
  if (!balls.length) return undefined;
  const at = each(k => (Math.min(...balls.map(b => b.at[k]! - b.reachM)) + Math.max(...balls.map(b => b.at[k]! + b.reachM))) / 2);
  return { at, reachM: Math.max(...balls.map(b => Math.hypot(...b.at.map((x, k) => x - at[k]!)) + b.reachM)) };
}
const shared = new Map<string, Common>();
export function partsOf(key: FormKey): Common {
  const name = nameOf(key), had = shared.get(name);
  if (had) return had;
  const f = formOf(key), top = f.K.P.reduce((a, p, i) => f.K.r[i]! > 0 ? Math.max(a, p[2] + f.K.r[i]!) : a, 0.01), all = { at: [0, 0, 0] as const, reachM: f.reachM * 1.02, count: 1 },
    leafy = ballOf(f.bunches.map(b => ({ at: b.at, reachM: b.reachM * 1.02 }))) ?? all, made: Common = {
    form: key, reachM: f.reachM, crown: f.bunches.length ? [f.K.R, f.K.base, f.K.H] : [0, 0.95 * top, top], thickM: f.K.D / 2,
    pieces: [{ number: 0 }, ...f.bunches.map((_, number) => ({ number })), { number: 0 }],
    groups: [{ ...all, mesh: WOOD, ...!key.log && { postM: f.K.D / 2 } }, ...f.bunches.map(b => ({ count: 1, at: b.at, reachM: b.reachM * 1.02, mesh: LEAVES })), { ...leafy, count: 1, mesh: CROWN }],
  };
  shared.set(name, made);
  return made;
}

const whole = new WeakMap<ReturnType<typeof placedSpecies>, Map<string, Common>>();
export function wholeOf(form: FormKey): Common {
  const species = placedSpecies(form.species);
  let forms = whole.get(species);
  if (!forms) whole.set(species, forms = new Map());
  const name = nameOf(form), had = forms.get(name);
  if (had) return had;
  const K = dimensions(species, placeOf(form));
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
