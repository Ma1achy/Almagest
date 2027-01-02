import { ledger } from '../../../../core/memory/ledger';
import * as det from '../../../../core/math/det';
import type { Vector3 } from '../../../../core/physics/matter/types';
import type { PieceGroup } from '../../../../makers/shared/records/things';
import { dimensions, stubM } from '../../../../makers/life/flora/growth/grow';
import { spraysReachM } from './sprays';
import { formOf, nameOf, placedSpecies, placeOf, type FormKey } from './form';
export interface Part { number: number }

// source: ESTIMATE, form.ts heldTo makes the leaves of a coarser step larger by some hundredths, so that they hide as much
const HELD = 1.05;
const WOOD = 0, LEAVES = 1, CROWN = 2;
interface Common { form: FormKey; pieces: Part[]; groups: PieceGroup[]; reachM: number; crown: Vector3; thickM: number }
// source: the same heap, 44 MB of the parts of fallen logs, each of which lies in one place only
const COMMON_BYTES = 1300, BUNCH_BYTES = 400;
const shared = ledger.map<string, Common>('parts of trees', ({ groups }) => COMMON_BYTES + BUNCH_BYTES * groups.length);
export function partsOf(key: FormKey): Common {
  const name = nameOf(key), had = shared.get(name);
  if (had) return had;
  const f = formOf(key), top = f.K.P.reduce((a, p, i) => f.K.r[i]! > 0 ? Math.max(a, p[2] + f.K.r[i]!) : a, 0.01), all = { at: [0, 0, 0] as const, reachM: f.reachM * HELD, count: 1 },
    made: Common = {
    form: key, reachM: f.reachM * HELD / 1.02, crown: f.bunches.length ? [f.K.R, f.K.base, f.K.H] : [0, 0.95 * top, top], thickM: f.K.D / 2,
    pieces: [{ number: 0 }, ...f.bunches.map((_, number) => ({ number })), { number: 0 }],
    groups: [{ ...all, mesh: WOOD, ...!key.log && { postM: f.K.D / 2 } }, ...f.bunches.map(b => ({ count: 1, at: b.at, reachM: b.reachM * HELD, mesh: LEAVES })), { ...all, mesh: CROWN }],
  };
  return shared.set(name, withSprays(made));
}
// source: OURS, the ball of a tree holds its finished leaves and the sprays that stand for them, whichever reach farther
function withSprays(made: Common): Common {
  const sprays = made.form.log ? 0 : spraysReachM(made.crown, made.form.species, placeOf(made.form).age), crown = made.groups.at(-1)!;
  made.groups[made.groups.length - 1] = { ...crown, at: [0, 0, 0], reachM: 1.02 * Math.max(made.reachM, sprays) };
  made.reachM = Math.max(made.reachM, sprays);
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
  const reachM = det.hypot(high, K.R, K.D), all = { at: [0, 0, 0] as const, reachM: reachM * 1.02, count: 1 };
  const made: Common = {
    form, reachM, crown: dead ? [0, 0.95 * dead, dead] : [K.R, K.base, K.H], thickM: K.D / 2,
    pieces: [{ number: 0 }, { number: 0 }],
    groups: [{ ...all, mesh: WOOD }, { ...all, count: 0, mesh: LEAVES }, { ...all, mesh: CROWN }],
  };
  forms.set(name, withSprays(made));
  return made;
}
