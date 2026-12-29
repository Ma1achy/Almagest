/** Life on a star as a scene holds it: which star, which world it quarries, how far along it is. The laws are the first pass's (old/rules.ts). What the page needs is here; the strands are made in a worker (jobs.ts). */
import type { BodyScene } from '../photometric/body/scene';
import { phase, rate } from '../universe/clock';
import type { JobSource } from '../engine/jobs';
import type { Moment } from '../universe/clock';
import { AU, DAY } from './old/cell';
import { course, infection, type Infection, type Stage } from './old/rules';
import { SOL } from './old/stars';
import type { ArcAsk, StarField } from './arc';
import kept from './kept-star.json';

export interface StarLife {
  /** Ids of the spheres. */ star: string; world: string; /** share of the star's light held back */ cover: number; arc: Infection['arc'];
  /** Of the strands. */ seed: number; strands: number; /** The world's round: angle at `from` (the study's axes), distance, year. */ orbit: { angle: number; au: number; days: number }; /** The field they leave by: the first pass's own star, or a field given. */ field: 'kept' | StarField;
  /** The moment for which the seed's lumps hold. */ from: Moment;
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
  return { ...scene, spheres: scene.spheres.map(s => s.id === l.world ? { ...s, position: at } : s) };
}
/** How far the world has gone round since the study's moment, radians. */
export const turnOf = (scene: BodyScene): number => 2 * Math.PI * phase(scene.time - scene.life!.from, rate(scene.life!.orbit.days * DAY));
/** What the strands of a scene are made from. The study's axes are right-handed, a scene's left-handed: y turns its sign. */
export function askOf(scene: BodyScene): LineAsk | null {
  const l = scene.life, star = l && scene.spheres.find(s => s.id === l.star), world = l && scene.spheres.find(s => s.id === l.world); if (!l || !star || !world) return null;
  return { field: l.field, radiusM: star.radiusM, seed: l.seed, strands: l.strands, planet: l.orbit.angle, au: l.orbit.au, planetM: world.radiusM, yearDays: l.orbit.days, out: l.arc.out, back: l.arc.back, flight: l.arc.flight, powerOut: l.arc.powerOut, powerBack: l.arc.powerBack };
}
/** As the page knows the work; the maker loads in the workers only. */
export const STAR_LIFE: JobSource = { id: 'star-life', jobs: { arc: { estimateMs: 8000, keep: '1', run: () => { throw new Error('This is worked out in a worker'); } } } };
