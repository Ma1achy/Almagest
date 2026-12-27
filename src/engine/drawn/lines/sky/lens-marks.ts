/**
 * Bright stars, and what crosses the lens: a satellite's trail, a ghost, cosmic rays. Which and how is the first engine's own text (stars.ts, star-marks.ts); here its marks, laid out once at
 * zoom 1, are hung in space or nailed to the page. The trail lies on the line that the engine's own light has (engine/light/sky/scene-light.wgsl satellite_trail).
 */
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_FGSTARS } from '../../../../core/stream/names';
import type { ProceduralGalaxyParams } from '../../../../makers/galaxy/types';
import { orientationOf, PLATE, UNIT_SCALE, type Camera } from '../camera';
import { Cls, INSTANCE_WORDS, KNOT_POOL } from '../classes';
import type { Vec3 } from '../curves';
import { dotWidth, FIRST } from '../dots';
import { packNoise } from '../noise';
import { withDefaults, type Params } from '../params';
import type { VectorRow } from '../parts';
import type { Group, Laid, Stamp } from '../galaxy/placed';
import { runStarMarks } from './star-marks';
import { describeStars, packStarJobs, starJobs, StarKind } from './stars';
import type { DrawingsMeta, Variation } from '../variation';

/** engine/light/sky/hash.wgsl pcg3d_sky. */
function pcg3dSky(a: number, b: number, c: number): number[] {
  let [x, y, z] = [a, b, c].map(v => (Math.imul(v, 1664525) + 1013904223) >>> 0) as [number, number, number]; const mix = () => { x = (x + Math.imul(y, z)) >>> 0; y = (y + Math.imul(z, x)) >>> 0; z = (z + Math.imul(x, y)) >>> 0; };
  mix(); x = (x ^ x >>> 16) >>> 0; y = (y ^ y >>> 16) >>> 0; z = (z ^ z >>> 16) >>> 0; mix(); return [x, y, z];
}
/** The engine's trail: its direction, and a point of it as shares of the page. */
export function trailLine(seed: number) { const h = pcg3dSky((seed + 401) >>> 0, 19, 73).map(v => v / 4294967296); return { angle: .42 + .75 * h[0]!, at: [.39 + .22 * h[1]!, .39 + .22 * h[2]!] as const }; }

const FACE: Camera = { incl: 0, az: 0, pa: 0, winding: 1, zoom: 1 };
/** One mark in px of the old page, its kind of job, and which star it belongs to. `cx`, `cy`: the middle of its star, line or hit; `sx`, `sy`: of its star. `k`: its size; a dot's is a share of its own. `pen`: a drawn star's pen. */
export interface Mark { cx: number; cy: number; x: number; y: number; k: number; rot: number; tile: number; knot: boolean; pen?: number; kind: number; star: number; sx: number; sy: number }
/** The old marks of these parameters. `line`: the trail's angle in place of its own. */
export function starList(P: Params, V: Variation, meta: DrawingsMeta, line?: number): Mark[] {
  const D = describeStars(P, V, meta, undefined, P.seed >>> 0); if (!D) return []; if (line !== undefined) for (const c of D.ctxs) if (c.picks.trail) c.picks.trail = { ...c.picks.trail, ta: line, off: 0 };
  const { jobs, nSlots } = starJobs(D, P, FACE, orientationOf(FACE)), b = packStarJobs(jobs), F = new Float32Array(INSTANCE_WORDS * nSlots), U = new Uint32Array(F.buffer), cls = new Uint32Array(nSlots), pool = new Uint32Array(KNOT_POOL + V.dotPool.length); pool.set(V.knotPool.slice(0, KNOT_POOL)); pool.set(V.dotPool, KNOT_POOL);
  runStarMarks({ jobsF: new Float32Array(b), jobsU: new Uint32Array(b), u: { n_jobs: jobs.length, n_slots: nSlots, key: P.seed >>> 0, n_dot_pool: V.dotPool.length, pen_dot: 1, wobble: 0, out_base: 0 }, pool, dotBase: new Float32Array(meta.dots.size.length).fill(1), noise: packNoise() }, cls, F, U);
  const out: Mark[] = []; let star = -1, sx = PLATE / 2, sy = PLATE / 2; for (const j of jobs) { if (j.kind === StarKind.heart) { star++; [sx, sy] = j.c; } for (let i = j.first; i < j.first + j.n; i++) { if (cls[i] === Cls.none) continue; const o = INSTANCE_WORDS * i, c = F[o + 4]!, s = F[o + 5]!; out.push({ cx: j.c[0], cy: j.c[1], x: F[o]! - j.c[0], y: F[o + 1]! - j.c[1], k: Math.hypot(c, s), rot: Math.atan2(s, c), tile: U[o + 2]!, knot: cls[i] === Cls.knot, ...(cls[i] === Cls.rstar && { pen: F[o + 3]! }), kind: j.kind, star, sx, sy }); } }
  return out;
}
/** Parameters of the first engine for a lone star of ours: between its two presets, `Star: faint` and `Star: bright, with spikes`. */
function loneStar(p: ProceduralGalaxyParams): Partial<Params> { const t = Math.min(1.1, Math.max(0, ((p.starSubjectBright ?? .9) - .24) / .81)), of = (a: number, b: number) => a + (b - a) * t; return { starBright: of(.35, .92), spikes: of(.3, .9), starRings: of(.1, .55), bleed: of(0, .65) }; }
/** Where our star scenes have their stars (procedural.ts): the bright one, then those beside it. */
function ourStar(p: ProceduralGalaxyParams, i: number): Vec3 { if (p.subjectMode === 'star' && !i) return [0, 0, 1.25]; const k = p.subjectMode === 'star' ? i - 1 : i, r = (c: number) => (randF32(p.seed >>> 0, STREAM_PHOTO_FGSTARS, 50 + k, c) - .5) * 4.8; return [r(0), r(1), r(2)]; }

/** All of it, for placed.ts: a lone star always; a trail, a ghost and cosmic rays each in a group of its own. `lay` puts down a drawing of the star sheet. */
export function lensStamps(p: ProceduralGalaxyParams, V: Variation, meta: DrawingsMeta, lay: (r: VectorRow, group: Group, on: Pick<Laid, 'centre' | 'normal' | 'least'>) => void): Stamp[] {
  const seed = p.seed >>> 0, out: Stamp[] = [], alone = p.subjectMode === 'star' || p.subjectMode === 'artefact', page = trailLine(seed), base = { seed, cosmicAuto: 1 as const, ovStar: 0 };
  const hang = (group: Group, list: Mark[], place: (m: Mark) => Vec3) => { for (const m of list) {
    const nailed = m.kind === StarKind.trail || m.kind === StarKind.cosmic, ghost = m.kind === StarKind.ghostDisc || m.kind === StarKind.ghostRing, u = nailed ? 1 : UNIT_SCALE;
    const centre: Vec3 = m.kind === StarKind.trail ? [page.at[0], page.at[1], 0] : nailed ? [.5 + (m.cx - PLATE / 2) / PLATE, .5 + (m.cy - PLATE / 2) / PLATE, 0] : place(m), on = { board: nailed ? 'page' as const : ghost ? 'ghost' as const : true, centre, normal: [0, 0, 0] as Vec3, least: 1 };
    if (m.pen !== undefined) { const c = Math.cos(m.rot), s = Math.sin(m.rot), size = m.k / u; lay({ atlas: 'sstars', tile: m.tile, x: PLATE / 2 + m.x / u, y: PLATE / 2 + m.y / u, alpha: 1, ps: m.pen, m: [c * size, s * size, -s * size, c * size] }, group, on); continue; }
    out.push({ ...on, group, fades: false, alpha: 1, at: [m.x / u, m.y / u, 0], u: [Math.cos(m.rot), Math.sin(m.rot), 0], v: [-Math.sin(m.rot), Math.cos(m.rot), 0], sheet: m.knot ? 'knots' : 'dots', tile: m.tile, wide: m.knot ? m.k * FIRST.pen : dotWidth(meta.dots.size[m.tile] ?? 8, m.k), grow: 0 }); } };
  if (p.subjectMode === 'star') hang('base', starList(withDefaults({ ...base, ...loneStar(p), subject: 'star' }), V, meta), m => ourStar(p, m.star));
  for (const kind of ['trail', 'ghost', 'cosmic'] as const) hang(kind, starList(withDefaults(alone ? { ...base, subject: 'artefact', artefact: kind, starBright: .5 } : { ...base, ovArtefact: kind, spikes: .7 }), V, meta, page.angle), m => alone ? ourStar(p, m.star) : [(m.sx - PLATE / 2) / UNIT_SCALE, (m.sy - PLATE / 2) / UNIT_SCALE, 1.4]);
  return out;
}
