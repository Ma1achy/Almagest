/** Life on a star as a scene holds it: which star, which world it quarries, how far along it is. The laws are the first pass's (old/rules.ts). What the page needs is here; the strands are made in a worker (jobs.ts). */
import type { BodyScene } from '../photometric/body/scene';
import { phase as turned, rate, seconds, steps, window } from '../universe/clock';
import type { JobSource } from '../engine/jobs';
import type { Moment } from '../universe/clock';
import { AU, DAY, YEAR } from './old/cell';
import { course, infection, phase, type Infection, type Stage } from './old/rules';
import { SOL } from './old/stars';
import type { ArcAsk, StarField } from './arc';
import { KEY, MAT, type MatForm } from './mat';
import kept from './kept-star.json';

export interface StarLife {
  /** Ids of the spheres. */ star: string; world: string; /** share of the star's light held back */ cover: number; arc: Infection['arc'];
  /** Of the strands. */ seed: number; strands: number; /** The world's round: angle at `from` (the study's axes), distance, year. */ orbit: { angle: number; au: number; days: number }; /** The field they leave by: the first pass's own star, or a field given. */ field: 'kept' | StarField;
  /** Near by, the line is veils (veil.ts). */ veils: boolean;
  /** The moment for which the seed's lumps hold. */ from: Moment;
  /** Seed of the pattern of the dark growth over the star (mat.ts); absent: only its cover counts. `hours`: of the star's own patterns. */ growth?: number; hours: number;
  /** The course of this infection (rules.ts), and its year at `from`: its cover follows from the clock. Absent: it stays. */ course?: { seed: number; year: number };
  /** Its cells show in the clouds of the quarried world (quarry.ts). */ quarry?: true;
  /** Cells that fly now over those in `arc`, each way (onOrbit). */ flying?: { out: number; back: number };
}
/** The record of a star like the Sun at the year its cover first passes `cover` in this stage (record.ts of the first pass). */
export function solAt(stage: Stage, cover: number, seed = 77): Infection & { year: number } {
  const c = course(SOL, 0, seed, -1, 0, 5)!; let was = infection(SOL, c, 0).cover;
  for (let t = 0; t < 400; t += .01) { const i = infection(SOL, c, t); if (i.stage === stage && (i.cover - cover) * (was - cover) <= 0) return { year: t, ...i }; was = i.cover; }
  throw new RangeError(`This star never comes to ${stage} at ${cover}`);
}
export type LineAsk = Omit<ArcAsk, 'field'> & { field: 'kept' | StarField };
const KEPT: StarField = kept;
export const fieldOf = (f: LineAsk['field']): StarField => f === 'kept' ? KEPT : f;
export const KEPT_STAR = { radiusM: kept.radiusM, kelvin: kept.kelvin } as const;
/** The world where its orbit has it at the scene's moment, as `Arc.place` of the first pass: a circle in the plane of the star's middle. The strands go round with it. */
export function onOrbit(scene: BodyScene): BodyScene {
  const l = scene.life, star = l && scene.spheres.find(s => s.id === l.star); if (!l || !star) return scene;
  const a = l.orbit.angle + turnOf(scene), d = l.orbit.au * AU, at = [star.position[0] + d * Math.cos(a), star.position[1] - d * Math.sin(a), star.position[2]] as [number, number, number];
  const i = l.course && stateAt(l.course.seed, l.course.year + yearsSince(scene)), life = i ? { ...l, cover: i.cover, flying: { out: i.arc.out / l.arc.out, back: i.arc.back / l.arc.back } } : l;
  return { ...scene, life, spheres: scene.spheres.map(s => s.id === l.world ? { ...s, position: at } : s) };
}
const yearsSince = (scene: BodyScene): number => seconds(scene.time - scene.life!.from) / YEAR;
const stateAt = (seed: number, year: number): Infection => infection(SOL, course(SOL, 0, seed, -1, 0, 5)!, year);
/** How far a falling mat founders, 0 to 1: whole at the top of its bloom, all holes when it has sunk by a factor e (as in the study's clip and sheet: whole at .37, all holes at .12). */
export function founders(seed: number, year: number): number { const c = course(SOL, 0, seed, -1, 0, 5)!, p = phase(c, year); if (!p.falling) return 0; const t = Math.min(1, Math.max(0, Math.log(.97 * c.K / Math.max(p.cover, 1e-9)))); return t * t * (3 - 2 * t); }
/** The pattern at a key moment, KEY days apart, counted from the study's. */
export function growthAt(l: StarLife, key: number): MatForm { return { seed: l.growth!, days: key * KEY, rot: l.course ? Math.round(100 * founders(l.course.seed, l.course.year + key * KEY * DAY / YEAR)) / 100 : 0 }; }
/** Which key a moment follows, and how far it is to the next. */
export function keyAt(scene: BodyScene): { key: number; share: number } { const w = window(scene.time - scene.life!.from, steps(KEY * DAY)); return { key: Number(w.number), share: w.share }; }
export const softAt = (rot: number): number => MAT.soft + (MAT.foundering - MAT.soft) * rot;
/** How far the world has gone round since the study's moment, radians. */
export const turnOf = (scene: BodyScene): number => 2 * Math.PI * turned(scene.time - scene.life!.from, rate(scene.life!.orbit.days * DAY));
/** What the strands of a scene are made from. The study's axes are right-handed, a scene's left-handed: y turns its sign. */
export function askOf(scene: BodyScene): LineAsk | null {
  const l = scene.life, star = l && scene.spheres.find(s => s.id === l.star), world = l && scene.spheres.find(s => s.id === l.world); if (!l || !star || !world) return null;
  return { field: l.field, radiusM: star.radiusM, seed: l.seed, strands: l.strands, planet: l.orbit.angle, au: l.orbit.au, planetM: world.radiusM, yearDays: l.orbit.days, out: l.arc.out, back: l.arc.back, flight: l.arc.flight, powerOut: l.arc.powerOut, powerBack: l.arc.powerBack };
}
/** As the page knows the work; the maker loads in the workers only. */
export const STAR_LIFE: JobSource = { id: 'star-life', jobs: { arc: { estimateMs: 8000, keep: '1', run: () => { throw new Error('This is worked out in a worker'); } }, cells: { estimateMs: 6000, keep: '1', run: () => { throw new Error('This is worked out in a worker'); } }, crowd: { estimateMs: 6000, keep: '1', run: () => { throw new Error('This is worked out in a worker'); } } } };
