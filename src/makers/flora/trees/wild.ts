/**
 * Trees and bushes that no list holds: a whole record of a species, drawn from its address. World -> lineage -> species: a world has a handful of lineages, each with a leaf, a habit and a bark of
 * its own; a lineage has spread over the climates and has a kind in many of them, which is still of its family but as large, thick, toothed or thorny as that climate makes it. What climate makes of
 * a tree is the old rule (makers/flora/growth/invent.ts); what the family makes of it is here. The 84 known kinds are points in the same space and are not touched.
 *
 * The name of a species is its address, so that any worker and any later visit makes the same one from the name alone, and nobody has to send a record.
 */
import { byName, childOf, draw } from '../../../core/chain';
import type { Pigment } from '../../../core/light/pigment';
import { type Past, leafOf } from '../../../kinds/planet/living/record';
import { type V3, clamp, mix, smooth } from '../kit';
import type { LeafSpec, Outline } from '../growth/leaf';
import type { Species } from '../growth/grow';
import { from } from '../growth/flora';
import { invent } from '../growth/invent';
import { BUSHES, SPECIES } from '../growth/species';

/** The same on all of a world: its seed in the chain, its star, K, light over the Earth's, pull and air over the Earth's. Rounded, for they stand in names. */
export interface Home { world: number; star: number; light: number; g: number; air: number }
export const homeOf = (p: Past, gravity: number, pressure: number): Home => ({ world: p.world, star: Math.round(p.star / 100) * 100, light: Math.round(p.light * 10) / 10, g: Math.round(gravity / 0.981) / 10, air: Math.round(clamp(pressure / 101325, 0.1, 30) * 10) / 10 });
/** Lineages of a world; steps of the climates, C and share, in which a lineage may have a kind; and the layers of a wood it may have one in. */
export const LINEAGES = 9, STEP_C = 5, STEP_WET = 0.2, LEAST_C = -20, LAYERS = ['canopy', 'shade', 'low'] as const;
export interface Address { home: Home; lineage: number; warm: number; wet: number; layer: number }
export const nameFor = ({ home: h, lineage, warm, wet, layer }: Address): string => ['wild', h.world, h.star / 100, Math.round(h.light * 10), Math.round(h.g * 10), Math.round(h.air * 10), lineage, warm, wet, layer].join(':');
export const isWild = (name: string): boolean => name.startsWith('wild:');
export function addressOf(name: string): Address { const [, world, star, light, g, air, lineage, warm, wet, layer] = name.split(':').map(Number) as number[]; return { home: { world: world!, star: star! * 100, light: light! / 10, g: g! / 10, air: air! / 10 }, lineage: lineage!, warm: warm!, wet: wet!, layer: layer! }; }

/** What all kinds of a lineage share. */
export interface Lineage { seed: number; /** Broad blades of a drawn outline, feathers, hands, or needles in whorls. */ leaf: 'blade' | 'feather' | 'hand' | 'needle'; p: number; q: number; lobes: number; deep: number; slim: number; set: 'spiral' | 'flat' | 'pairs' | 'tuft'; habit: 'spire' | 'dome' | 'umbrella' | 'vase' | 'column'; bark: Species['bark']['kind']; tone: number; hue: number; red: number; crook: number; angle: number; sag: number; thorns: boolean; flowers: boolean; tint: V3; pigment: Pigment }
const lineages = new Map<string, Lineage>();
export function lineageOf(home: Home, n: number): Lineage {
  const k = `${home.world},${home.star},${home.light},${n}`, had = lineages.get(k); if (had) return had;
  const seed = childOf(childOf(home.world, 'community'), 'species', n), u = (use: string, a = 0, b = 1) => a + (b - a) * draw(seed, `lineage.${use}`), one = <T>(use: string, all: readonly (readonly [T, number])[]): T => { let r = u(use) * all.reduce((s, x) => s + x[1], 0); for (const [v, w] of all) if ((r -= w) <= 0) return v; return all[all.length - 1]![0]; };
  // Its leaves are the world's, with a bent of the family's own: more green, more yellow, a red in some.
  const w = leafOf({ world: home.world, star: home.star, light: home.light }), lobed = u('lobed') < 0.4, l: Lineage = {
    seed, leaf: one('leaf', [['blade', 0.56], ['feather', 0.16], ['hand', 0.1], ['needle', 0.18]] as const), p: u('p', 0.25, 1.5), q: u('q', 0.3, 1.25), lobes: lobed ? Math.round(u('lobes', 2, 7)) : 0, deep: u('deep', 0.2, 0.75), slim: u('slim') ** 1.3 * 0.75 + 0.12,
    set: one('set', [['spiral', 0.45], ['flat', 0.25], ['pairs', 0.22], ['tuft', 0.08]] as const), habit: one('habit', [['dome', 0.42], ['vase', 0.18], ['umbrella', 0.14], ['spire', 0.18], ['column', 0.08]] as const), bark: one('bark', [['ridge', 3], ['plate', 2], ['paper', 1], ['flake', 2], ['fibre', 1.5], ['peel', 1.5], ['hide', 2.5]] as const),
    tone: u('tone', 0.09, 0.42), hue: u('hue', -0.12, 0.2), red: u('red') ** 1.6, crook: u('crook', 0.05, 0.75), angle: u('angle', 0.55, 1.4), sag: u('sag', -0.05, 0.65), thorns: u('thorns') < 0.18, flowers: u('flowers') < 0.3,
    tint: ([[0.62, 0.60, 0.56], [0.62, 0.46, 0.05], [0.55, 0.12, 0.16], [0.36, 0.22, 0.55], [0.62, 0.36, 0.42]] as const)[Math.floor(u('tint') * 5)]! as unknown as V3,
    pigment: { ...w, chl: w.chl * u('chl', 0.75, 1.3), car: w.car * u('car', 0.7, 1.5), ant: w.ant + (u('ant') < 0.12 ? u('much', 6, 18) : 0) },
  };
  lineages.set(k, l); return l;
}
const vase = (t: number) => 0.2 + 0.85 * smooth(0, 0.85, t) * Math.sqrt(clamp(1.25 - t, 0, 1)), columnar = (t: number) => 0.35 + 0.65 * Math.sin(Math.PI * clamp(t * 0.9 + 0.08, 0, 1)) ** 0.6, dome = (t: number) => Math.sqrt(clamp(1 - ((t - 0.38) / 0.64) ** 2, 0, 1)) * smooth(-0.12, 0.10, t);
/** Whether a lineage ever made a kind for such a place. */
export const lives = (a: Address): boolean => draw(byName(lineageOf(a.home, a.lineage).seed, 'species', `${a.warm} ${a.wet} ${a.layer}`), 'wild.there') < (a.layer === 2 ? 0.45 : 0.38);
/** The middle of its climate, before it is drawn a little aside. */
export const climateOf = (a: Pick<Address, 'warm' | 'wet'>): [C: number, wet: number] => [LEAST_C + (a.warm + 0.5) * STEP_C, (a.wet + 0.5) * STEP_WET];

const kept = new Map<string, Species>();
export function wildNamed(name: string): Species {
  const had = kept.get(name); if (had) return had;
  const a = addressOf(name), { home } = a, L = lineageOf(home, a.lineage), seed = byName(L.seed, 'species', `${a.warm} ${a.wet} ${a.layer}`), u = (use: string, lo = 0, hi = 1) => lo + (hi - lo) * draw(seed, `wild.${use.toLowerCase().replace(' ', '-')}`), [C, wet] = climateOf(a), T = C + u('T', -2, 2), W = clamp(wet + u('wet', -0.07, 0.07), 0.03, 1);
  const low = a.layer === 2, dry = 1 - W, cold = smooth(5, -4, T), needle = L.leaf === 'needle';
  // What the climate makes of any tree. The rule draws its own chances from a number: the species' seed.
  const S = invent(name, { T, swing: 14, wet: W, wind: mix(0.12, 0.45, cold), fire: smooth(0.1, 0.25, W) * smooth(0.6, 0.4, W), browse: 0.35, g: home.g, air: home.air, star: home.star, sun: 0.9 }, seed % 1000003);
  const H = low ? clamp(S.H * u('H', 0.06, 0.2), 0.5, 5) : a.layer === 1 ? S.H * u('H', 0.45, 0.85) : S.H, slender = (H / 45) ** 1.5 * Math.sqrt(home.g), D = low ? Math.max(0.02, H * u('D', 0.018, 0.035)) : Math.max(H ** 1.12 * 0.02 * home.g ** 0.25 * u('D', 0.8, 1.35), slender);
  // A kind differs from its family by a step, not by a leap.
  const near = (v: number, use: string, by: number) => v * Math.exp(by * (2 * u(use) - 1)), size = clamp(S.leaf.L / (S.leaf.shape === 'feather' ? 2.4 : 1), 0.008, 0.45) * mix(1, 0.6, Number(low)) * near(1, 'size', 0.35);
  const lobes = Math.max(0, L.lobes ? L.lobes + Math.round(2 * u('lobes') - 1) : 0), teeth = S.leaf.shape !== 'feather' && S.leaf.shape !== 'fan' && S.leaf.lobes ? S.leaf.lobes * 2 : 0, slim = clamp(near(L.slim, 'slim', 0.3) * mix(1, 0.75, smooth(0.45, 0.8, dry)), 0.05, 1.1);
  const leaf: LeafSpec = needle ? { shape: 'needle' as Outline, L: clamp(0.012 + 0.06 * L.p * smooth(-8, 16, T), 0.008, 0.16), W: 0.0014 + 0.0009 * L.q, curl: 0.4 * L.slim }
    : L.leaf === 'feather' ? { shape: 'feather' as Outline, L: size * 2.6, W: size * 1.25, deep: clamp(slim * 0.55, 0.14, 0.5), pairs: Math.round(near(3 + 11 * L.p, 'pairs', 0.3)), stalk: 0.15, curl: u('curl', 0.2, 0.8), twice: dry > 0.55 && L.q > 0.8 }
    : L.leaf === 'hand' ? { shape: 'fan' as Outline, L: size * 1.2, W: size * 1.2, lobes: 3 + 2 * Math.round(clamp(L.lobes || 2, 1, 4) / 2), deep: clamp(near(L.deep, 'deep', 0.3), 0.15, 0.85), stalk: u('stalk', 0.3, 0.7), curl: u('curl', 0.2, 0.7), fold: 0.25 }
    : { shape: 'drawn' as Outline, L: size, W: size * slim, p: near(L.p, 'p', 0.2), q: near(L.q, 'q', 0.2), lobes, deep: lobes ? clamp(near(L.deep, 'deep', 0.3), 0.1, 0.8) : 0, teeth: lobes ? 0 : teeth, fold: u('fold', 0.05, 0.4), curl: u('curl', 0.1, 0.8), wave: u('wave') ** 3 * 0.2, stalk: u('stalk', 0.05, 0.4) };
  const habit = needle && !low && L.habit !== 'umbrella' ? 'spire' : L.habit, narrow = { spire: 0.17, column: 0.12, dome: 0.33, vase: 0.36, umbrella: 0.42 }[habit], profile = { spire: S.form === 'whorl' ? S.profile : SPECIES.spruce!.profile, column: columnar, dome, vase, umbrella: SPECIES.kapok!.profile }[habit];
  const tone = clamp(near(L.tone, 'tone', 0.25), 0.05, 0.6), top: V3 = [tone * (1.06 + L.hue), tone, tone * (0.88 - L.hue)], evergreen = needle || S.evergreen, base = needle ? low ? BUSHES.gorse! : (habit === 'spire' ? SPECIES.spruce! : SPECIES.pine!) : SPECIES.maple!;
  const thick = evergreen ? 0.9 : 0.6, gap = needle ? 0.0013 : clamp(size * slim * 0.75, 0.006, 0.07), len = needle ? S.shoot.len : clamp(size * 3, 0.08, 0.45);
  const made = from(base, name, '', {
    H, D, R: clamp(H * near(narrow, 'R', 0.25) * (low ? 2.1 : 1), 0.2, 17), base: low ? 0.05 : { spire: u('base', 0.04, 0.3), column: u('base', 0.05, 0.2), dome: u('base', 0.18, 0.42), vase: u('base', 0.25, 0.5), umbrella: u('base', 0.5, 0.68) }[habit], profile,
    limbs: Math.round(near(needle ? 26 : 12, 'limbs', 0.4)), angle: [near(L.angle, 'angle', 0.15), near(0.5, 'angle top', 0.3)], crook: clamp(near(L.crook, 'crook', 0.3) + 0.25 * smooth(0.6, 0.9, dry) + 0.2 * cold, 0.02, 0.95), lead: { spire: 0.97, column: 0.9, dome: u('lead', 0.25, 0.75), vase: u('lead', 0.05, 0.3), umbrella: 0.15 }[habit],
    clumps: S.clumps, clump: S.clump, marks: Math.round(clamp(900 + 60 * (H * narrow) ** 2, 700, 7000)), even: u('even', 0.2, 0.85), up: u('up', 0.05, 0.65), sag: near(L.sag, 'sag', 0.3) * home.g, lai: S.lai, tip: needle ? base.tip : clamp(0.0014 + size * 0.012, 0.0014, 0.007), hollow: u('hollow', 0.05, 0.4),
    planks: low ? undefined : S.planks, roots: S.roots, flare: S.flare, folds: S.folds, stilts: undefined, bottle: !low && dry > 0.75 && u('bottle') < 0.2 ? u('bottle size', 0.3, 0.9) : 0, felt: dry > 0.6 ? u('felt', 0, 0.45) : 0, evergreen, red: evergreen ? 0 : clamp(L.red + u('red', -0.2, 0.2), 0, 1), gloss: S.gloss, stems: low ? Math.round(u('stems', 4, 11)) : u('stems') < 0.07 ? 3 : 1,
    leaf, shoot: { ...needle ? {} : { len, r: 0.0014 + size * 0.01, side: Math.round(u('side', 2, 4)), angle: near(0.78, 'twig', 0.25), part: 0.55, set: L.set, gap, lean: near(0.95, 'lean', 0.15), level: u('level', 0.3, 0.9), hang: W > 0.7 && T > 16 ? u('hang', 0, 0.45) : 0 }, extra: L.thorns && dry > 0.4 ? { kind: 'thorn', share: 0.9, size: 0.02 + 0.03 * L.p } : L.flowers && !needle ? { kind: 'blossom', share: u('blossom', 0.1, 0.5), size: u('petal', 0.006, 0.02) } : needle ? { kind: 'cone', share: 0.04, size: u('cone', 0.02, 0.07) } : undefined },
    pigment: { ...L.pigment, chl: near(L.pigment.chl, 'chl', 0.18) * mix(1, 0.75, smooth(0.6, 0.9, dry)), car: near(L.pigment.car, 'car', 0.2), ant: L.pigment.ant * u('ant', 0.6, 1.3), body: (L.pigment.body ?? 0.6) + thick - 0.6 },
    ...L.flowers ? { tips: [L.tint, 0.5] as [V3, number] } : {},
    bark: { kind: L.bark, cell: clamp(D * 0.7, 0.12, 1.4), depth: Math.min(S.bark.depth, D * 0.05), top, low: [top[0] * 0.32, top[1] * 0.3, top[2] * 0.28], odd: [top[0] * 1.35, top[1] * 1.3, top[2] * 1.22], moss: S.bark.moss, lichen: S.bark.lichen },
    niche: { T, dT: u('dT', 3.2, 5.2), wet: W, dw: u('dw', 0.1, 0.19), shade: a.layer === 1 ? u('shade', 0.6, 0.98) : a.layer === 2 ? u('shade', 0.03, 0.8) : u('shade', 0.04, 0.6) },
  });
  if (kept.size > 1500) kept.clear(); kept.set(name, made); return made;
}
/** Every kind whose climate is near this one, by name. */
export function kindsNear(home: Home, T: number, wet: number, layer: number): string[] {
  const out: string[] = [], w = Math.floor((T - LEAST_C) / STEP_C), m = Math.floor(wet / STEP_WET);
  for (let lineage = 0; lineage < LINEAGES; lineage++) for (let a = w - 1; a <= w + 1; a++) for (let b = Math.max(0, m - 1); b <= Math.min(4, m + 1); b++) { const at = { home, lineage, warm: a, wet: b, layer }; if (a >= 0 && lives(at)) out.push(nameFor(at)); }
  return out;
}
