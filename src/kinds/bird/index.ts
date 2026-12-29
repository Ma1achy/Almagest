/**
 * Birds of every kind the builder knows, doing one thing in a loop: swimming, standing, flying. Feathers are laid one by one (src/fauna); what each is made of is pigment
 * and thin layers. No kind is put into the world yet: only scenes ask for birds.
 */
import { stream } from '../../core/stream';
import { kind, type Item, type Made } from '../../engine/kind';
import { STACKS } from '../../engine/matter/feather';
import { substance } from '../../engine/matter/substances';
import { NONE, materialRow, type MaterialRow } from '../../engine/matter/types';
import { BIRDS } from '../../fauna/bird-kinds';
import { HOWS, bird as grown, type How } from '../../fauna/birds';
import { BIRD_BUILDER, type Bird } from '../../fauna/bird-core';
import { phase, rate } from '../../universe/clock';
import birdWgsl from './bird.wgsl?raw';

/** `ahead`: how far it is in its loop when the clock stands at nought, 0 to 1. */
export interface Fowl { form: Bird; own: number; ahead: number }
const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
const MATTER = {
  white: of('white feather', 0.45), dark: of('dark feather', 0.45), rust: of('rust feather', 0.45), yellow: of('yellow feather', 0.45), red: of('red feather', 0.45), blue: of('blue feather', 0.45),
  ...Object.fromEntries(STACKS.map((nm, i) => [`gloss${i}`, of(`feather gloss ${nm}`, 0.45)])) as Record<'gloss0' | 'gloss1' | 'gloss2' | 'gloss3' | 'gloss4', MaterialRow>,
};
/**
 * Share of the feathers laid, each the larger for it, so that all together cover the same. Beside it how far such a bird may be off for each metre of its trunk: set by eye after
 * the first maker, who asks that a feather show two pixels of itself; not measured.
 */
const LAID = [0.015, 0.05, 0.1, 0.2, 0.5, 1] as const, OFF = [0.6, 0.08, 0.03, 0.018, 0.01, 0.005, 0.0025] as const, BYTES = [0, 1.5e5, 4e5, 1.2e6, 2e6, 7e6, 2.4e7] as const, MS = [100, 300, 700, 1200, 2500, 6000] as const;
const factsOf = (b: Fowl) => BIRDS[b.form.kind]!;

export const bird = kind({
  id: 'bird',
  under: ['body'],
  reachM: ({ data: b }) => factsOf(b).reachM[b.form.how]!,
  levels: OFF.map((off, l) => ({
    error: (b: Fowl) => ({ lengthM: off * factsOf(b).trunkM, light: 0.01 }), bytes: () => BYTES[l]!, whole: true as const, ...l ? { needs: { job: `laid${l}` } } : { corners: 60 },
  })),
  row: {
    fixed: { halves: 'vec3f', lift: 'f32', own: 'f32', seen: 'f32', white: 'material', dark: 'material', rust: 'material', yellow: 'material', red: 'material', blue: 'material', gloss0: 'material', gloss1: 'material', gloss2: 'material', gloss3: 'material', gloss4: 'material' },
    time: { now: 'f32' },
  },
  fixed: (b: Fowl) => { const f = factsOf(b), t = f.trunkM; return { halves: [0.5 * t, 0.24 * t, 0.24 * t] as const, lift: f.liftM[b.form.how]!, own: b.own, seen: 1200 * f.trunkM + 100, ...MATTER }; },
  time: (b, t) => ({ now: (phase(t, rate(1 / factsOf(b).hz[b.form.how]!)) + b.ahead) % 1 }),
  jobs: Object.fromEntries(LAID.map((d, i) => [`laid${i + 1}`, { estimateMs: MS[i]!, keep: BIRD_BUILDER, of: (b: Fowl) => b.form, run: (b: Bird): Made => grown(b, d) }])),
  gpu: { wgsl: birdWgsl },
});
const forms = new Map<string, Bird>();
/** Bird number `n`, for scenes. */
export function someBird(n: number, place: Item<Fowl>['place'], id: string, how: How, hen = false, ahead = stream(n, 'animal.ahead') / 2 ** 32): Item<Fowl> {
  const k = BIRDS.findIndex(b => b.id === id); if (k < 0) throw new Error(`No bird '${id}'`);
  // The same object for the same bird: a job is then asked for once.
  const key = `${k} ${how} ${hen}`, form = forms.get(key) ?? { kind: k, seed: 12, hen, how: HOWS.indexOf(how) }; forms.set(key, form);
  return { n, place, data: { form, own: stream(n, 'animal.own') / 2 ** 32, ahead } };
}
