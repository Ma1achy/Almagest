/**
 * Lands of the old makers met on generated worlds. A world that carries imagined life (universe/common.ts) has one seed for all of it. The land that lives on its ground is drawn from those whose needs
 * (needs.ts) the world meets, those rather that are near to what its sea and land have in common (kin.ts); where none is met nothing grows. The seed then moves within that land, by layers:
 *
 *   planet     which land, how much of the fit ground it holds, how thick it stands, the pigments its star asks for
 *   terrain    where its patches lie, and which of two sister species has a district
 *   species    a small step from the old maker's own plan (makers/alien/old/life-core/genome.ts `kin`), borne by this world's pull
 *   variation  the single plant: its own form, size, turn, lean and tint (kinds/alien-wild)
 *
 * The plans are the old makers' (lands.json, by tools/alien/lands.ts) and stay as they are there. Pure: the same seed, planet and place always give the same.
 */
import { byName, childOf, draw } from '../../../core/chain';
import type { Here } from '../../../kinds/planet/living/causes';
import type { Planet } from '../../../kinds/planet/living/record';
import { levelAt } from '../../../kinds/planet/living/globe';
import { clamp, mix, noise, sat, smooth } from '../../land/noise';
import { leafColour } from '../../../core/pigment';
import { type Kin, kinOf } from '../kin';
import { Rand } from '../old/living-ground/kit.ts';
import { type Genome, type Home, kin, limits, pigments } from '../old/life-core/genome.ts';
import type { Glow } from '../old/alien-lands/world.ts';
import { LANDS, NEEDS, type LandName, type Needs, within } from './needs';
import kept from './lands.json';

type V3 = [number, number, number];
/** A kind of an old land as its maker sowed it: plants to the square metre where they thrive, width of a clump, m, how strongly clumps part, sizes over the plan's own, the light it gives. */
export interface Plan { g: Genome; n: number; patch: number; gather?: number; size?: readonly number[]; /** How much oftener small ones come than large. */ over?: number; glow?: Glow }
interface Kept { home: Home; plans: readonly Plan[] }
const KEPT = kept as unknown as Readonly<Record<LandName, Kept | undefined>>;
/** The spars of SEL (makers/alien/old/alien-lands/worlds.ts): bunches in three sizes, as thick as they stood there. They are glass, no plan of a plant. */
const SPARS: readonly Plan[] = ([[7, 1, 3.6], [2.3, 0.5, 1.5], [0.8, 0.14, 0.55]] as const).map(([d, a, b], i) => ({ g: { id: `sel-spar-${i}`, line: 'sel-spar', seed: 77 + i, kind: 'plant', size: 1 }, n: 1 / d ** 2, patch: 38, gather: 0.95, size: [a, b], over: 2.2 }));
const SEL_HOME: Home = { seed: 77, g: 0.826, air: 1, T: 7, wet: 0.24, wind: 0.35, star: 6600, light: 1.1 };
const keptOf = (name: LandName): Kept | undefined => name === 'sel' ? { home: SEL_HOME, plans: SPARS } : KEPT[name];
export const plansOf = (name: LandName): readonly Plan[] => keptOf(name)?.plans ?? [];

/** One of two sister species of a plan, on one world. */
export interface Sort extends Omit<Plan, 'g'> { /** Which plan, and which sister. */ of: number; sister: 0 | 1; seed: number; g: Genome; /** Where between the land's driest and wettest ground it does best, 0 to 1. */ wet: number }
/** Few numbers from which a worker makes the whole land again. */
export interface LandKey { name: LandName; seed: number; home: Home; /** One face always to its star. */ still?: true }
export interface Land extends LandKey { needs: Needs; sorts: readonly Sort[]; /** Share of the ground that suits it which it holds. */ holds: number; soil: V3; kin: Kin }

/** The first meridian of a world that turns one face to its star stays under it (universe/systems/orbit.ts): there the star's height is the sine of the way from it. */
const OVER = [0, 0.12, 2, 3] as const;
/** What the world is to a plant, rounded: it stands in the names of forms. */
function homeFor(seed: number, p: Planet, star: number): Home {
  const r = (x: number, n: number) => Number(x.toPrecision(n));
  return { seed: seed % 1e6, g: r(p.gravity / 9.81, 2), air: r(p.pressure / 101325 * 288 / p.warmth, 2), T: Math.round(p.warmth - 273.15) + 0, wet: r(p.water, 2), wind: 0.3, star: Math.round(star / 100) * 100, light: r(p.past?.light ?? 1, 2) };
}
/** Ways round a world on which its climate is asked, by its latitude or the height of a star that never moves; and how much colder than the shore its uplands are, K. */
const WAYS: readonly V3[] = Array.from({ length: 41 }, (_, i) => { const s = i / 20 - 1, r = Math.sqrt(1 - s * s); return [[s, r, 0], [s, 0, r]] as V3[]; }).flat(), UP = [0, 7] as const;
/** How well a planet meets a land's needs, 0 to 1. Warmth and wetness are for the place to say; here only whether such places can be. */
export function meets(n: Needs, p: Planet, star: number): number {
  if (n.still !== undefined && n.still !== !!p.still || n.suns !== undefined && n.suns > (p.suns ?? 1)) return 0;
  let has = 0; for (const d of WAYS) { const lit = p.still ? within(n.height ?? OVER, d[0]) : 1; if (lit > has) for (const up of UP) has = Math.max(has, lit * within(n.T, levelAt(p, d) - 273.15 - up)); }
  return within(n.star, star) * within(n.light, p.past?.light ?? 1) * within(n.pull, p.gravity / 9.81) * within(n.air, p.pressure / 1e5) * has;
}
/** Less than this and it is not met. */
const LEAST = 0.08;
/** Nearness of a land to what the life of the world has in common: by the colour of its living light. */
function near(name: LandName, k: Kin): number {
  const g = plansOf(name).filter(p => p.glow).map(p => p.glow!.peak); if (!g.length) return 1;
  return k.glowNm === null ? 0.25 : 0.4 + 1.2 * Math.max(...g.map(nm => Math.exp(-(((nm - k.glowNm!) / 40) ** 2))));
}
/** The lands whose needs a world meets, each with its weight. */
export function fitting(seed: number, p: Planet, star: number): { name: LandName; weight: number }[] {
  const k = kinOf(seed, star);
  return LANDS.filter(name => plansOf(name).length).map(name => ({ name, met: meets(NEEDS[name], p, star) })).filter(x => x.met > LEAST).map(({ name, met }) => ({ name, weight: met * near(name, k) }));
}

const lands = new Map<string, Land>();
/** The name of the land that lives on a world, or null: some draws and nothing grown. `seed`: of its imagined life; `star`: warmth of its star, K. */
export function landNameOf(seed: number | undefined, p: Planet, star: number): LandName | null {
  if (seed === undefined) return null;
  // Each land draws for itself, so that one more never changes who had won between the others.
  let name: LandName | null = null, best = Infinity;
  for (const x of fitting(seed, p, star)) { const t = -Math.log(1 - draw(byName(seed, 'land', x.name), 'wild.land')) / x.weight; if (t < best) { best = t; name = x.name; } }
  return name;
}
/** That land. */
export function landOf(seed: number | undefined, p: Planet, star: number): Land | null {
  const name = landNameOf(seed, p, star); return name && landFrom({ name, seed: seed!, home: homeFor(seed!, p, star), ...p.still && { still: true } });
}
/** The same land from its key, made once in each worker. */
export function landFrom({ name, seed, home, still }: LandKey): Land {
  const key = JSON.stringify([name, seed, home, !!still]), had = lands.get(key); if (had) return had;
  const s = byName(seed, 'land', name), needs: Needs = NEEDS[name], k = kinOf(seed, home.star), u = (use: string) => draw(s, `wild.${use}`), tone = Math.exp(0.35 * (u('soil') - 0.5)), warm = 0.12 * (u('hue') - 0.5), thick = Math.exp(0.9 * (u('thick') - 0.5));
  const land: Land = {
    name, seed, home, ...still && { still }, needs, kin: k, holds: mix(0.45, 0.95, u('holds')), soil: [needs.soil[0] * tone * (1 + warm), needs.soil[1] * tone, needs.soil[2] * tone * (1 - warm)],
    sorts: plansOf(name).flatMap((p, of) => ([0, 1] as const).map(sister => sortOf(p, of, sister, s, keptOf(name)!.home, home, k, thick))),
  };
  if (lands.size > 40) lands.clear(); lands.set(key, land); return land;
}
/** Steps of the two sisters from the plan: 0.12 is another plant of its kind, 0.45 another species (makers/alien/old/life-core/genome.ts). */
const STEP = [0.16, 0.34] as const;
function sortOf(p: Plan, of: number, sister: 0 | 1, land: number, was: Home, home: Home, k: Kin, thick: number): Sort {
  const seed = childOf(childOf(land, 'community', sister), 'species', of), u = (use: string) => draw(seed, `wild.${use}`), many = p.n * thick * Math.exp(0.7 * (u('many') - 0.5)), patch = p.patch * Math.exp(0.6 * (u('patch') - 0.5)), wet = u('wet');
  if (!p.g.plant) return { ...p, g: { ...p.g, seed }, of, sister, seed, n: many, patch, wet };
  const g = kin(p.g, seed % 99991, STEP[sister]), plant = g.plant!;
  // The same chances under both stars: what is left is what the star makes of a leaf.
  const law = (h: Home) => pigments(h, new Rand(of + 3)), a = law(was), b = law(home), dye = plant.pigment, dusk = clamp((dye.dusk ?? 0) + (b.dusk ?? 0) - (a.dusk ?? 0), 0, 1.2);
  plant.pigment = { ...dye, chl: dye.chl * clamp(b.chl / a.chl, 0.5, 2), car: dye.car * clamp(b.car / a.car, 0.5, 2.5) * Math.exp(0.3 * k.pigment.lean), dusk };
  // Flesh leans to the colour that the animals of the same descent have.
  const mean = (c: readonly number[]) => (c[0]! + c[1]! + c[2]!) / 3, hue = k.skin.map(v => v / mean(k.skin));
  plant.flesh = plant.flesh.map((v, i) => clamp(v * mix(1, hue[i]!, 0.3), 0.03, 0.7)) as V3;
  // Parts that stand in whorls do so in the number that is common to the world's life; those that wind round their stem still do.
  if (sister) plant.axes = plant.axes.map(x => Math.abs(x.phi - 2.39996) < 0.01 ? x : { ...x, phi: 2 * Math.PI / k.whorl });
  // Weak pull lets it stand higher, strong pull thickens what holds it.
  const high = g.size > 0.8 ? clamp((was.g / home.g) ** 0.5, 0.55, 1.5) : 1;
  return { ...p, g: limits({ ...g, id: `${g.id}~${sister}`, size: g.size * high }, home).g, of, sister, seed, n: many / high ** 2, patch, wet };
}

/** How well a place suits the land, 0 to 1: its warmth, water and soil, and dry ground under it. */
export function suits(land: Pick<Land, 'needs'>, h: Here): number {
  if (h.bank < 0) return 0;
  const n = land.needs, k = within(n.T, h.T) * within(n.wet, h.wet) * (n.shore ? within(n.shore, h.h) : smooth(0.5, 0.15, h.salt)) * smooth(0.02, 0.14, h.soil) * smooth(1.5, 0.9, Math.hypot(h.gx, h.gy)) * (1 - h.snow);
  return Math.sqrt(k);
}
/** Share of a place's ordinary trees, plants and their colour that has given way to the land, 0 to 1. It asks nothing of trees, plants or light. */
export const claim = (land: Land, h: Here, dir: readonly number[]): number => land.needs.displaces * taken(land, h, dir);
/** The way to the light that leaves can turn to: the star that never moves, or the noon of a world with days. On the body's axes, for a place `dir`. */
export function lightAt(land: Pick<Land, 'still'>, dir: readonly number[]): V3 { if (land.still) return [1, 0, 0]; const r = Math.hypot(dir[0]!, dir[1]!) || 1; return [dir[0]! / r, dir[1]! / r, 0]; }
/** How thick the land's own kinds stand at a place, 0 to 1: in broad patches that its seed lays out, no more than the place suits it. */
export function taken(land: Land, h: Here, dir: readonly number[]): number {
  const k = suits(land, h) * (land.still ? within(land.needs.height ?? OVER, dir[0]!) : 1); if (k <= 0) return 0;
  const s = childOf(land.seed, 'land') >>> 8, at = (f: number, q: number) => noise(dir[0]! * f + q, dir[1]! * f, dir[2]! * f, s + q), v = 0.6 * at(5, 0) + 0.4 * at(90, 1) + 0.3 * at(1700, 2) + 0.15 * at(12000, 3);
  // `noise` has a spread of about 1: at -1.2 nearly all of it lies above.
  const bar = mix(0.9, -1.1, land.holds);
  return Math.min(1, k * 1.25) * smooth(bar - 0.14, bar + 0.14, v);
}
/** How much of a place each sort has, by its number: the wetter ones in the hollows, and one of two sisters in a district. */
export function holdsAt(land: Land, q: number, h: Here, dir: readonly number[]): number {
  const s = land.sorts[q]!, [a, , , b] = land.needs.wet, x = sat((h.wet - a) / (b - a)), like = Math.exp(-(((x - mix(0.3, 0.75, s.wet)) / 0.42) ** 2)), f = 2600;
  const side = noise(dir[0]! * f + s.of * 7.1, dir[1]! * f, dir[2]! * f, (childOf(land.seed, 'community') >>> 8) + s.of) + 0.35 * noise(dir[0]! * 9 * f, dir[1]! * 9 * f + s.of, dir[2]! * 9 * f, 5), share = smooth(-0.3, 0.3, side);
  return like * (s.sister ? share : 1 - share);
}
/** Whether a clump of a sort is there, 0 to 1, by the lattice's metres (makers/alien/old/wild-worlds/grow.ts `strew`). */
export function clump(s: Sort, x: number, y: number): number { const p = s.patch, k = (s.seed >>> 8) & 0xffff; return mix(1, smooth(-0.25, 0.45, noise(x / p + s.of * 5.1, y / p, s.of * 2.3, k) + 0.5 * noise(x / p * 2.7, y / p * 2.7, s.of, k)), s.gather ?? 0.9); }

/** Colour of a plant from afar, and the ground it hides, m2 of leaves over the square of its size. */
const LEAF = 0.22, looks = new WeakMap<Sort, V3>();
const lookOf = (s: Sort, star: number): V3 => { let c = looks.get(s); if (!c) { const p = s.g.plant; looks.set(s, c = !p ? [0.5, 0.52, 0.52] : p.organ.gills ? [...p.flesh] : [...leafColour(p.pigment, star).refl]); } return c; };
/** What the ground of the land sends back at 610, 550 and 465 nm, as bare soil close by and with what stands on it where a texel, `sample` m wide, is wider than the plants. For a place that `claim` gives it. */
export function groundOf(land: Land, h: Here, dir: readonly number[], sample: number): V3 {
  const { x, y } = h, k = childOf(land.seed, 'land', 1) >>> 8, n = 0.5 * noise(x / 75, y / 75, 1, k) + (sample < 6 ? 0.6 * noise(x / 9, y / 9, 2, k) : 0) + (sample < 0.2 ? 0.7 * noise(x / 0.4, y / 0.4, 3, k) : 0), wet = 1 - 0.35 * smooth(0.5, 1, h.wet), out = land.soil.map(v => v * wet * (1 + 0.13 * n)) as V3;
  land.sorts.forEach((s, q) => {
    const wide = smooth(0.25, 0.8, sample / s.g.size); if (!wide) return;
    const [a, b] = s.size ?? [0.4, 1.2], leaf = LEAF * s.n * (s.g.size * mix(a!, b!, 0.45)) ** 2 * holdsAt(land, q, h, dir) * (sample < 0.7 * s.patch ? clump(s, x, y) : 1 - 0.5 * (s.gather ?? 0.9)), hides = wide * (1 - Math.exp(-leaf)), c = lookOf(s, land.home.star);
    for (let i = 0; i < 3; i++) out[i] = mix(out[i]!, c[i]! * 0.8, hides);
  });
  return out;
}
