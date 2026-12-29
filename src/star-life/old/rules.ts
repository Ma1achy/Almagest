// The rules of star life: who is infected, since when, by whom, how far along, and what it leaves on planets. Pure functions of (seed, stars, edits, time).
// Nothing steps in time: every value is a formula of t, so any moment is reached at the same cost and with the same bits. Years and parsecs.
import { AU, C, DAY, PC, SUN, YEAR, cells, coatMass, crossing, dimmed, drivePower, feast, feedDays, lift, shed, warmYears } from './cell';
import { clamp, exp, hash, ln, sqrt, u01, wait } from './num';
export type Stage = 'none' | 'early' | 'bloom' | 'collapse';
/** What the rules need to know of a planet. The engine takes these from the body's own record. `deck`: pressure, bar, where cells gather. */
export interface World { au: number; mass: number; /** Bar at the ground, and shares of it by volume. */ p: number; co2: number; n2: number; ch4?: number; /** Molar mass of the air, g. */ mu: number; g: number; /** Liquid water on the ground. */ wet: boolean; R: number }
export interface Star { id: number; x: number; y: number; z: number; /** Suns. */ L: number; M: number; Rs: number; T: number; worlds: World[] }
export const LAW = {
  /** Push of light over weight for an empty cell. It must float to feed: below, it falls into the star; above, it is blown away. For a coat this thick the Sun gives 1.00, a red dwarf .02, a hot white star over 10. DERIVED; the width of the band is OURS. */ float: [0.45, 2.2] as [number, number],
  /** Days: division on the star, and hanging in the quarry's air while a coat grows. OURS: of the order of a flight, so that no one step rules. */ divide: 6, quarry: 9,
  /** Push of the drive, m/s2. OURS: one Earth gravity gives a few days a flight, fast beside a planet's year, slow beside light. */ push: 10,
  /** Share that lives through one round (star, planet, star). A cell must beat 1/2, since each round makes two of one. OURS; the scatter makes doubling times of .5 to 3 years. */ live: [0.512, 0.545] as [number, number],
  /** Cells in the first landing. */ landing: 1e9,
  /** Stage names by cover, share of the star's light held back. .1 % is near what careful star watching finds today; 3 % is 2 K on an Earth. OURS. */ early: 1e-6, bloom: 0.03,
  /** Voyages. Cover from which cells leave for other stars; speed over c; share of the store that may be spent keeping warm. */ ripe: 0.01, speed: [0.05, 0.12] as [number, number], warm: 0.6,
  /** Chance that a voyage from one ripe star to another in range ever makes a lasting landing, and the mean years between tries once it can. OURS: low, so that infected stars stay in patches. */ land: 0.55, tries: 260,
  /** Nitrogen that kills half the predators in a day, bar, and how sharply. Nitrogen gas sits in the metal-sulphur site that splits their prey's shell, as it sits in the enzyme that fixes nitrogen, which is half full near .1 bar (PRIOR). Pressure where they live is what counts. */ dose: 0.06, steep: 3,
  /** Deck where cells and predators meet: the air's column must stop the arrivals but still be cool: near this pressure, bar. */ deck: 0.05,
  /** Chance that a rain of dead predators starts something on a wet world. OURS: low; the owner asks for "a chance". */ seed: 0.12,
  /** Rarity: mean number of outbreaks begun in a cube of `cube` pc in `span` years; each lasts at most `span` and reaches at most `far` pc. OURS. */ cube: 400, span: 12000, far: 60, births: 0.35,
};
/** Carbon in the air, kg: what a quarry holds. */
export const carbon = (w: World): number => { const A = 4 * Math.PI * w.R * w.R, air = w.p * 1e5 / w.g * A; return air * 12 / w.mu * (w.co2 + (w.ch4 ?? 0)); };
/** Carbon-bearing air is a candidate. It must also hold enough for a bloom and be thick enough to brake in: 1 Pa of carbon gas. */
export const quarry = (w: World): boolean => (w.co2 + (w.ch4 ?? 0)) * w.p > 1e-5 && carbon(w) > 1e14;
/** Best quarry of a system: the nearest to the point where a cell neither gains nor loses heat among those rich enough. */
/** Can cells live on this star at all? */
export const host = (s: Star): boolean => { const f = lift(s.L * SUN.L, s.M * SUN.M); return f >= LAW.float[0] && f <= LAW.float[1]; };
export function chooseQuarry(s: Star): number { if (!host(s)) return -1; let best = -1, v = Infinity; const f = feast(s.L * SUN.L) / AU; s.worlds.forEach((w, i) => { if (!quarry(w)) return; const c = Math.abs(ln(w.au / f)) - 0.15 * ln(carbon(w) / 1e16) / 2.3; if (c < v) { v = c; best = i; } }); return best; }
/** Nitrogen pressure where the predators hunt, bar. */
export const nitrogen = (w: World): number => w.n2 * Math.min(LAW.deck, w.p);
/** Share of predators alive after a day at a nitrogen pressure. */
export const survive = (bar: number): number => 1 / (1 + (bar / LAW.dose) ** LAW.steep);
/** They sink in time. On a world whose lower air is nitrogen they meet the full pressure on the way: this is the dose of a wet world like ours. */
export const dose = (w: World): number => w.n2 * Math.min(w.p, 10 * LAW.deck);
/** One round of life in days, and how fast numbers grow with it, per year. */
export function round(s: Star, w: World, live: number): { flight: number; feed: number; days: number; rate: number } { const flight = crossing(w.au * AU, LAW.push).seconds / DAY, feed = feedDays(s.L * SUN.L, s.Rs * SUN.R), days = 2 * flight + feed + LAW.divide + LAW.quarry; return { flight, feed, days, rate: ln(2 * live) * 365.25 / days }; }

/** How one infection goes, fixed at landing. All later states are formulas of these. */
export interface Course { t0: number; first: number; K: number; r: number; quarry: number; days: number; flight: number; /** Year of the predators' arrival (Infinity: never). */ hunter: number; /** Year the hunters first reached the system, whether they lived or not. */ visit: number; /** Carbon gone at. */ spent: number; seed: number; from: number; /** Landings since the origin. */ steps: number; /** Line of descent: the outbreak it belongs to. */ line: number }
export function course(s: Star, t0: number, seed: number, from: number, steps: number, line: number): Course | null {
  const q = chooseQuarry(s); if (q < 0) return null; const w = s.worlds[q]!, live = LAW.live[0] + (LAW.live[1] - LAW.live[0]) * u01(seed, s.id, 1), n = round(s, w, live);
  // Crowding: under a mat there is less light, feeding takes longer and more are lost. Growth stops where 2 live exp(-m c/(1-c)) = 1. m is drawn so that this falls between .12 and .42.
  const c = 0.12 + 0.30 * u01(seed, s.id, 2) ** 1.3; const first = LAW.landing / cells(1, s.Rs * SUN.R);
  // Carbon carried off for good: every round about half the coats are lost to the star.
  const perYear = cells(c, s.Rs * SUN.R) * coatMass() * 0.5 * 365.25 / n.days, spent = t0 + grown(first, c, n.rate, 0.5 * c) + 0.5 * carbon(w) / perYear;
  return { t0, first, K: c, r: n.rate, quarry: q, days: n.days, flight: n.flight, hunter: Infinity, visit: Infinity, spent, seed, from, steps, line };
}
/** Years from cover a to cover b while growing toward K. */
export const grown = (a: number, K: number, r: number, b: number): number => ln((b / (K - b)) * ((K - a) / a)) / r;
const logistic = (a: number, K: number, r: number, t: number): number => { const e = exp(-r * t); return K / (1 + (K / a - 1) * e); };
/** Blooms come again. After the first one a star's life falls into numbered windows of equal length; in each the mat grows from the same low level, stands, and falls at its own time to that level again. No window needs the one before. */
export interface Phase { cover: number; falling: boolean; cause: 'hunters' | 'carbon' | 'crowding' | null; window: number }
const LOW = 0.004;
export function phase(c: Course, t: number): Phase {
  if (t < c.t0) return { cover: 0, falling: false, cause: null, window: -1 };
  const x = 0.97 * c.K, tK = c.t0 + grown(c.first, c.K, c.r, x), fall = 7.5 * c.days / 365.25;              // e-folding time of a fall: a few rounds of life
  // Mats over .24 hold themselves up only while light passes: they founder. Thinner ones stand until hunters come or the carbon is gone.
  const founders = c.K > 0.24, stand = founders ? 4 + 14 * u01(c.seed, 31) : Infinity; const end = Math.min(tK + stand, Math.max(c.hunter, c.t0), c.spent); const cause: Phase['cause'] = end === c.spent ? 'carbon' : end === tK + stand ? 'crowding' : c.hunter <= end ? 'hunters' : null;
  if (t < end) return { cover: logistic(c.first, c.K, c.r, t - c.t0), falling: false, cause: null, window: 0 };
  const top = logistic(c.first, c.K, c.r, end - c.t0);
  if (cause === 'carbon') return { cover: top * exp(-(t - end) / fall), falling: true, cause, window: 0 };
  const hunted = c.hunter < Infinity, K = hunted ? Math.min(c.K, 0.05 + 0.05 * u01(c.seed, 33)) : c.K, low = Math.min(LOW, 0.5 * top), drop = fall * ln(top / low);
  if (t < end + drop) return { cover: top * exp(-(t - end) / fall), falling: true, cause, window: 0 };
  // With hunters present the prey is kept in check: small blooms, never the great one.
  const rise = grown(low, K, c.r, 0.97 * K), last = 0.97 * K, d2 = fall * ln(last / low), long = rise + d2 + (hunted ? 6 : 20), spare = long - rise - d2, u = (t - end - drop) / long, k = Math.floor(u), v = (u - k) * long;
  const start = spare * 0.6 * u01(c.seed, 35, k), stand2 = spare * (0.2 + 0.2 * u01(c.seed, 36, k)); if (t > c.spent) { const was = phase({ ...c, spent: Infinity }, c.spent); return { cover: was.cover * exp(-(t - c.spent) / fall), falling: true, cause: 'carbon', window: was.window }; }
  if (v < start) return { cover: low, falling: false, cause: null, window: k + 1 }; const g = v - start; if (g < rise) return { cover: logistic(low, K, c.r, g), falling: false, cause: null, window: k + 1 };
  if (g < rise + stand2) return { cover: last, falling: false, cause: null, window: k + 1 }; const f = Math.min(d2, g - rise - stand2); return { cover: last * exp(-f / fall), falling: f < d2, cause: f < d2 ? (hunted ? 'hunters' : 'crowding') : null, window: k + 1 };
}
export const stageOf = (p: Phase): Stage => p.cover < LAW.early ? 'none' : p.falling && p.cover >= LOW * 1.01 ? 'collapse' : p.cover >= LAW.bloom ? 'bloom' : 'early';

/** The record of one star that the engine reads. */
export interface Infection { star: number; stage: Stage; cover: number; /** Years since landing. */ age: number; /** Index of the planet it quarries, -1 none. */ source: number; predator: boolean; cause: Phase['cause']; line: number; steps: number; /** Suns: the light everything else uses. */ L: number;
  /** The arc: cells a second each way, seconds in flight, W in the line on the way out and back, m/s2. */ arc: { out: number; back: number; flight: number; powerOut: number; powerBack: number; push: number }; /** W stored, kg/s gained by the star's life. */ stored: number; seed: number }
export function infection(s: Star, c: Course | null, t: number): Infection {
  const none: Infection = { star: s.id, stage: 'none', cover: 0, age: 0, source: -1, predator: false, cause: null, line: 0, steps: 0, L: s.L, arc: { out: 0, back: 0, flight: 0, powerOut: 0, powerBack: 0, push: 0 }, stored: 0, seed: 0 }; if (!c || t < c.t0) return none;
  const p = phase(c, t), N = cells(p.cover, s.Rs * SUN.R), live = 0.5 * exp(c.r * c.days / 365.25), cycle = c.days * DAY, out = 0.5 * N / cycle, back = out * live, m = coatMass();
  // Outbound: half a coat and a third of a store. Inbound: a whole coat, the store nearly whole.
  const W = (mass: number) => drivePower(LAW.push, mass) * c.flight * DAY;
  return { star: s.id, stage: stageOf(p), cover: p.cover, age: t - c.t0, source: c.quarry, predator: t >= c.hunter, cause: p.cause, line: c.line, steps: c.steps, L: dimmed(s.L, p.cover), arc: { out, back, flight: c.flight * DAY, powerOut: out * W(m), powerBack: back * W(1.2 * m), push: LAW.push }, stored: dimmed(s.L * SUN.L, 0) * p.cover - N * shed() / 2, seed: c.seed };
}

/** A world whose life began from dead hunters. What passes over is chemistry: the building blocks, their handedness, the oils of the first skins, a few metal catalysts. No body plan passes over. */
export interface Seeding { star: number; world: number; year: number; line: number; steps: number }
export interface Kinship { chem: 'water-carbon'; /** +1 or -1: which mirror form its amino acids take. */ hand: 1 | -1; /** Which of the possible side chains it uses, 20 of 64 as bits. */ blocks: [number, number]; /** Metal in its first catalysts. */ metal: 'iron' | 'nickel' | 'manganese' | 'cobalt'; oil: number }
const METALS = ['iron', 'nickel', 'manganese', 'cobalt'] as const;
/** Traits from a line's seed, with small losses at each step of the way. A world of its own passes its own seed and 0 steps. */
export function kinship(line: number, steps: number, way = 0): Kinship { const b: [number, number] = [0, 0]; let n = 0, i = 0; while (n < 20) { const k = hash(line, 41, i++) & 63, w = k >> 5, m = 1 << (k & 31); if (b[w]! & m) continue; b[w]! |= m; n++; } for (let s = 0; s < steps; s++) if (u01(line, 43, way, s) < 0.12) { const k = hash(line, 44, way, s) & 63; b[k >> 5]! ^= 1 << (k & 31); } return { chem: 'water-carbon', hand: u01(line, 40) < 0.5 ? 1 : -1, blocks: b, metal: METALS[hash(line, 42) & 3]!, oil: 14 + (hash(line, 45) % 7) }; }
const bits = (x: number): number => { let n = 0; for (x >>>= 0; x; x &= x - 1) n++; return n; };
/** 0 strangers .. 1 the same: share of building blocks in common beyond chance, nothing if the hands differ. */
export const relation = (a: Kinship, b: Kinship): number => { if (a.hand !== b.hand) return 0; const both = bits(a.blocks[0] & b.blocks[0]) + bits(a.blocks[1] & b.blocks[1]); return clamp((both / 20 - 20 / 64) / (1 - 20 / 64), 0, 1) * (a.metal === b.metal ? 1 : 0.6); };

/** One outbreak: every star it ever reaches, in order of arrival. Bounded in reach and time, so a place only needs the outbreaks that begin near it. */
export interface Outbreak { line: number; origin: number; begins: number; courses: Map<number, Course>; seeded: Seeding[] }
export function outbreak(stars: Star[], origin: Star, begins: number, line: number): Outbreak {
  const sorted = [...stars].sort((a, b) => a.id - b.id), courses = new Map<number, Course>(), near = (a: Star, b: Star) => sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2), box = sorted.filter(s => near(s, origin) <= LAW.far && chooseQuarry(s) >= 0);
  const v = LAW.speed[0] + (LAW.speed[1] - LAW.speed[0]) * u01(line, 3), pcy = v * C * YEAR / PC, range = pcy * warmYears() * LAW.warm;
  // Earliest arrival first (Dijkstra). Every wait belongs to a pair of stars, never to the order they are visited in. Ties go to the lower number.
  const at = new Map<number, { t: number; from: number; steps: number }>(); at.set(origin.id, { t: begins, from: -1, steps: 0 }); const done = new Set<number>(), byId = new Map(box.map(s => [s.id, s]));
  for (;;) { let k = -1, bt = Infinity; for (const [id, a] of at) if (!done.has(id) && (a.t < bt || (a.t === bt && id < k))) { k = id; bt = a.t; } if (k < 0 || bt > begins + LAW.span) break; done.add(k); const s = byId.get(k); if (!s) continue; const a = at.get(k)!, c = course(s, a.t, hash(line, s.id, 5), a.from, a.steps, line); if (!c) continue; courses.set(k, c);
    if (c.K <= LAW.ripe) continue; const ripe = c.t0 + grown(c.first, c.K, c.r, LAW.ripe);
    for (const o of box) { if (done.has(o.id)) continue; const d = near(s, o); if (d > range || u01(line, s.id, o.id, 6) > LAW.land) continue; const t = ripe + wait(LAW.tries * (d / 3) ** 2 / Math.max(0.05, sqrt(o.L)), line, s.id, o.id, 7) + d / pcy, old = at.get(o.id); if (t < begins + LAW.span && (!old || t < old.t)) at.set(o.id, { t, from: s.id, steps: a.steps + 1 }); } }
  hunters(sorted, courses, line, pcy, range); const seeded: Seeding[] = [];
  for (const [id, c] of [...courses].sort((a, b) => a[0] - b[0])) if (c.visit < Infinity) byId.get(id)!.worlds.forEach((w, i) => { if (i !== c.quarry && w.wet && survive(dose(w)) < 0.05 && u01(line, id, i, 9) < LAW.seed) seeded.push({ star: id, world: i, year: c.visit + wait(400, line, id, i, 10), line, steps: c.steps }); });
  return { line, origin: origin.id, begins, courses, seeded };
}
/** Hunters are carbon-and-water life that arose in the cloud drops of one quarry world early in the outbreak, where dead cells rained in with metal and heat. They travel dormant among cells that leave, and settle where the quarry's air is poor in nitrogen. */
function hunters(stars: Star[], courses: Map<number, Course>, line: number, pcy: number, range: number): void {
  const byId = new Map(stars.map(s => [s.id, s])), ok = (id: number) => survive(nitrogen(byId.get(id)!.worlds[courses.get(id)!.quarry]!)) > 0.5; let home = -1, first = Infinity; for (const [id, c] of courses) { const w = byId.get(id)!.worlds[c.quarry]!; if (!ok(id) || w.p < 0.3) continue; const t = c.t0 + wait(9000, line, id, 21); if (t < first || (t === first && id < home)) { first = t; home = id; } } if (home < 0) return;
  const at = new Map<number, number>([[home, first]]), done = new Set<number>(); for (;;) { let k = -1, bt = Infinity; for (const [id, t] of at) if (!done.has(id) && (t < bt || (t === bt && id < k))) { k = id; bt = t; } if (k < 0) break; done.add(k); const c = courses.get(k)!; courses.set(k, { ...c, visit: bt, hunter: ok(k) ? bt : Infinity }); if (!ok(k)) continue; const s = byId.get(k)!;
    for (const [id, o] of courses) { if (done.has(id)) continue; const q = byId.get(id)!, d = sqrt((s.x - q.x) ** 2 + (s.y - q.y) ** 2 + (s.z - q.z) ** 2); if (d > range || u01(line, k, id, 22) > 0.5) continue; const t = Math.max(o.t0, bt) + wait(500 * (d / 3) ** 2, line, k, id, 23) + d / pcy, old = at.get(id); if (old === undefined || t < old) at.set(id, t); } }
}
/** Outbreaks that can touch a cube of space at a time: numbered cubes and numbered spans of time, each with its own draw. */
export function outbreaksNear(seed: number, at: [number, number, number], t: number, r: number): { line: number; at: [number, number, number]; begins: number }[] { const S = LAW.cube, T = LAW.span, R = r + LAW.far, out: { line: number; at: [number, number, number]; begins: number }[] = [], lo = at.map(v => Math.floor((v - R) / S)), hi = at.map(v => Math.floor((v + R) / S)), k0 = Math.floor(t / T); for (let k = k0 - 1; k <= k0; k++) for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) { if (u01(seed, x, y, z, k, 61) > LAW.births) continue; const line = hash(seed, x, y, z, k, 62), p: [number, number, number] = [(x + u01(line, 1)) * S, (y + u01(line, 2)) * S, (z + u01(line, 3)) * S], begins = (k + u01(line, 4)) * T; if (t >= begins && t < begins + 2 * T && p.every((v, i) => Math.abs(v - at[i]!) <= R)) out.push({ line, at: p, begins }); } return out; }
/** What a distant watcher sees at a star is its past: light takes 3.2616 years a parsec. */
export const seenAt = (t: number, parsecs: number): number => t - parsecs * PC / (C * YEAR);
