/**
 * Between the old places and the engine: where an old place dressed an animal and put it into its scene, it now notes which body, in which stance and where (`animalsOf`), and the kind
 * alien-animal grows it. The names are those the old places call (life-core, aliens-2/views.ts, aliens-vesper/views.ts, alien-beasts/cast.ts), so that their text stays as it was.
 */
import { type Affine, type Scene, type V3, UNIT } from '../living-ground/kit.ts';
import type { Beast } from '../../fauna/beasts/cast';
import { type Ask, type Skel, stand } from '../../fauna/beasts/bones';
import { type Limb, type Plan } from '../../fauna/plans/anatomy';
import type { Coat, Wear } from '../../fauna/plans/cover';
import { type Stance, strike as struck } from '../../fauna/plans/stance';
import type { Being } from '../../fauna/plans/words';
import { DESIGNS } from '../../fauna/plans/bodies';
import { vary as varied, type Who } from '../../fauna/plans/records/vesper/vary';
import { GLOW } from '../../fauna/plans/records/vesper/coats';

export interface Put { being: Being; m: Affine }
const OBJECTS = new WeakMap<Scene, Map<number, Being>>();
/** The animals of a scene and the matrix each stands by. */
export function animalsOf(sc: Scene): Put[] {
  const l: Put[] = [], own = OBJECTS.get(sc);
  if (own) sc.copies((obj, m) => { const being = own.get(obj); if (being) l.push({ being, m }); });
  return l;
}

/** What is known of a plan besides its numbers: whose it is, and how it was grown. */
const OF = new WeakMap<Plan, { design: string; who?: Who }>();
for (const [design, d] of Object.entries(DESIGNS)) OF.set(d.plan, { design });
export function vary(P: Plan, who: Who): Plan { const made = varied(P, who); OF.set(made, { ...OF.get(P)!, who }); return made; }
export interface Body { P: Plan }
/** A body by its plan; or by its name. */
export const body = (P: Plan | string): Body => ({ P: typeof P === 'string' ? DESIGNS[P]!.plan : P });
const HOW = new WeakMap<Limb[], { stance: Stance; heights: Record<string, number> }>();
/** A stance as before; and how high the ground lay under each foot, for the ground itself does not travel to a worker. */
export function strike(P: Plan, rest: Limb[], s: Stance = {}): Limb[] {
  let key = ''; const heights: Record<string, number> = {}, G = s.ground, own = s.joints;
  const L = struck(P, rest, { ...s, joints: (k, J, l) => { key = k; return own?.(k, J, l); }, ground: G ? (x, y) => heights[key] = G(x, y) : undefined });
  HOW.set(L, { stance: s, heights }); return L;
}
/** A stance as a plain record: its numbers, and the name of the design's pose that has the joints outright. */
function told(design: string, s: Stance): Pick<Being, 'pose' | 'stance'> {
  const poses = DESIGNS[design]!.poses, { ground: _, joints, ...stance } = s; if (!joints) {
    // A stance goes over a named one: what that one has and this one has not is said to be none.
    const pose = Object.keys(poses)[0]!, none = Object.fromEntries(Object.keys(poses[pose]!).filter(k => !(k in s)).map(k => [k, null])); return { pose, stance: { ...none, ...stance } as typeof stance };
  }
  const pose = Object.keys(poses).find(n => poses[n]!.joints === joints); if (!pose) throw new Error(`A stance of ${design} that nobody named`);
  return { pose, stance };
}
/** Notes an animal that stands by itself at `m`. */
export function note(sc: Scene, being: Being, m: Affine): void { const obj = sc.object([]), own = OBJECTS.get(sc) ?? new Map<number, Being>(); OBJECTS.set(sc, own); own.set(obj, being); sc.put(obj, m); }
export interface Worn { obj: number; limbs: Limb[] }
function dress(sc: Scene, P: Plan, L: Limb[], o: Wear): Worn {
  const of = OF.get(P), how = HOW.get(L); if (!of || !how) throw new Error('An animal whose plan or stance is not known');
  const being: Being = { design: of.design, ...of.who && { who: of.who }, ...told(of.design, how.stance), heights: how.heights, ...o.wet && { wet: o.wet }, ...o.dust && { dust: o.dust }, ...o.soil && { soil: o.soil }, ...o.seed && { coatSeed: o.seed } }, obj = sc.object([]), own = OBJECTS.get(sc) ?? new Map<number, Being>(); OBJECTS.set(sc, own); own.set(obj, being); return { obj, limbs: L };
}
export const wear = (sc: Scene, R: Body, _: Coat | undefined, L: Limb[], o: Wear = {}): Worn => dress(sc, R.P, L, o);
/** aliens-vesper/views.ts, `dressed`: all of a kind wear the coat of the same seed, whoever they are. */
export const dressed = (sc: Scene, _: string, R: Body, L: Limb[], o: Readonly<Record<string, string>> = {}): Worn => dress(sc, R.P, L, { wet: +(o.wet ?? 0), dust: +(o.dust ?? 0), soil: [0.115, 0.082, 0.062] });
/** Lamps inside a lantern bell: her belly, in three places, so that ribs and young throw shadows on the skin (aliens-vesper/views.ts). */
export function kindle(sc: Scene, L: Limb[], m: Affine = UNIT, power = 1): void { const b = L.find(l => l.a.id === 'body')!; for (const t of [0.35, 0.6, 0.85]) { const p = b.st[Math.round(t * (b.st.length - 1))]!.p; const q: V3 = [p[0] - 0.085, p[1] + (t - 0.6) * 0.1, p[2]]; const s = Math.hypot(m[0]!, m[4]!, m[8]!); sc.lamps.push({ p: [0, 1, 2].map(i => m[4 * i]! * q[0] + m[4 * i + 1]! * q[1] + m[4 * i + 2]! * q[2] + m[4 * i + 3]!) as V3, r: 0.012 * s, i: GLOW.map(v => v * 0.55 * power * s * s) as V3 }); } sc.lampCell = 0.5; }

/** Of the first makers' animals: a worker finds one again by the case, the shot and its number (makers/alien/beasts/cases.ts). */
export interface Shown { sk: Skel; tri: number; hairs: number }
const BEASTS = new WeakMap<Scene, { b: Beast; ask: Ask & { breath?: number; sway?: V3 }; obj: number }[]>();
export const beastsOf = (sc: Scene) => BEASTS.get(sc) ?? [];
let staged: { stage: string; words: Readonly<Record<string, string>> } | undefined;
export function staging<T>(of: NonNullable<typeof staged>, f: () => T): T { const was = staged; staged = of; try { return f(); } finally { staged = was; } }
/** alien-beasts/cast.ts, `show`. */
export function show(sc: Scene, b: Beast, at: Affine, _px: number, ask: Ask & { breath?: number; sway?: V3 } = {}, _o?: unknown): Shown {
  const l = BEASTS.get(sc) ?? []; BEASTS.set(sc, l); const obj = sc.object([]), n = l.push({ b, ask, obj }) - 1;
  if (staged) { const own = OBJECTS.get(sc) ?? new Map<number, Being>(); OBJECTS.set(sc, own); own.set(obj, { design: `${staged.stage} ${n}`, pose: '', beast: { ...staged, n } }); }
  sc.put(obj, at); return { sk: stand(b.f, ask), tri: 0, hairs: 0 };
}
