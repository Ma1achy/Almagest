// source: first engine line work (commit 368ede2b6~1)
import { STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { randF32 } from '../../../../../core/random/rng';
import { evalYoungMidplaneZ, spiralArmAngleAtR, type GalaxyStructureContext } from '../../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { name, unit } from '../../placement/chance';
import { CpuShells, shellCurves, shellDots, type LimbGroup } from './shells';
import { ownCatalogue, skyItems, type SkyCatalogue } from '../sky/index';
import { skyMarks, type Eye } from '../sky/marks';
import { packNoise } from '../noise';
import { KNOT_POOL } from '../classes';
import type { ProceduralGalaxyParams } from '../../../../../makers/cosmos/galaxy/types';
import { dotWidth } from '../dots';
import { lensStamps } from '../sky/lens-marks';
import { layer, loose, placedDrawings, type Placed, type Sketches } from './placed';
import { armPhaseCpu, curves, type Curve, type Vec3 } from '../curves';
import { PLATE, UNIT_SCALE } from '../camera';
import { dustLanes, type DustLanes } from './lanes';
import { BAR_TIP_R, withDefaults, type Params } from '../params';
import type { StrokesMeta } from '../strokes';
import { makeVariation, type DrawingsMeta, type Variation } from '../variation';
import type { VectorSheet } from '../vector';

export interface FirstSheets { strokes: StrokesMeta; penlines: VectorSheet; dots: DrawingsMeta['dots']; cores: DrawingsMeta['cores']; sketches: Sketches }
export interface Ribbon { at: Float32Array; id: number; k: number; w: number; a: number; role: Curve['role']; taper: boolean; stretch: boolean;   thin?: Float32Array;   limb?: { pts: Vec3[]; q: number } }
export interface Hatch { a: Vec3; b: Vec3; offN: number; offY: number; offF: number; dAng: number; len: number; tile: number }
export interface FirstScene {   placed: Placed; ribbons: Ribbon[]; hatches: Hatch[];   gaps: { points: Vec3[]; reach: number; share: number; lines: Vec3[][]; width: number; often: number } }

const PAGE = { strokesAuto: 1, lineWorld: 1, dustAuto: 1, armsAuto: 1, discAuto: 1, barEnds: 1, dynAuto: 1, mergerLit: 1 } as const;
const RAD = Math.PI / 180, share = (v: number | undefined) => Math.min(1, Math.max(0, v ?? 0));

export function firstParams(ctx: GalaxyStructureContext): Params {
  const p = ctx.params, armless = ctx.placedPopulations || p.armStrength < .05 || !!p.irregularMode;
  const barred = ctx.wBar, ringAt = barred && !p.unrestricted && ctx.rings ? ctx.rings.inner : Math.max(p.ringR, .28) * (1 - barred) + barred * Math.max(p.ringR, BAR_TIP_R * Math.max(p.barLen, .25));
  return Object.assign(withDefaults({ ...PAGE, seed: p.seed >>> 0, arms: armless ? 0 : Math.min(Math.round(p.arms), ctx.arms.length), bulge: Math.min(1, p.bulge), bulgeSize: p.bulgeSize, pitch: p.pitchDeg, armStrength: p.armStrength, armWidth: p.armWidth, flocc: share(p.flocc),
    bar: p.bar > .05 && !ctx.placedPopulations ? share(p.bar) : 0, barLen: Math.max(p.barLen, .25), ring: ctx.placedPopulations ? 0 : share(p.ring), ringR: p.ringR, dust: share(p.dust), irr: p.irregularMode ? 1 : 0, sersicN: p.bulge >= .95 ? p.sersicN : 0,
    jet: share(p.jetStrength), streams: share(p.streamStrength), tail: share(p.outerTail), kind: ctx.placedPopulations ? 'merger' : 'auto' }), { ringAt });
}
export const metaOf = (s: FirstSheets) => ({ dots: s.dots, knots: { count: 160 }, stars: { count: 48 }, cores: s.cores, strokes: s.strokes, penlines: s.penlines, vectors: { ...s.sketches, penlines: s.penlines } });
export function firstVariation(ctx: GalaxyStructureContext, P: Params, sheets: FirstSheets): Variation {
  const p = ctx.params, seed = p.seed, V = makeVariation(P, metaOf(sheets)), r = (i: number, k: number) => randF32(seed, STREAM_PHOTO_VARIATION, i, k);
  V.lop = 0; V.arms.forEach((a, k) => { if (ctx.arms[k]) a.rmax = ctx.arms[k]!.rMax; });
  if (P.arms >= 1) V.spurs = ctx.spurs.map(s => ({ k: s.armIdx % P.arms, R0: s.r0, len: s.length, pk: Math.atan(Math.max(s.launchTanPitch, .35)) / RAD / Math.max(Math.min(P.pitch, 30), 4) }));
  const plain = { ...V }, theirs = (k: number, R: number) => armPhaseCpu(P, plain, R, k);
  V.own = {
    ...(P.arms >= 1 && { arm: (k, R) => ctx.winding * (spiralArmAngleAtR(ctx, k, R) - ctx.barAngleRad) - 2 * Math.PI * k / P.arms }),
    ...(P.arms >= 1 && { turn: k => { let c = 0, s = 0; for (let R = .6; R <= 2.6; R += .1) { const a = ctx.winding * (spiralArmAngleAtR(ctx, k, R) - ctx.barAngleRad) - 2 * Math.PI * k / P.arms - theirs(k, R); c += Math.cos(a); s += Math.sin(a); } return .3 + Math.atan2(s, c); } }),
    jet: { ang: 2 * Math.PI * r(800, 0), tilt: (p.jetTiltDeg ?? 18) * RAD, long: (1.55 + 1.4 * ctx.wEllip) * (.22 + .98 * Math.max(P.jet, 1e-3) ** .58) },
    streams: P.streams > .02 ? [0, 1].slice(0, p.streamCount === 1 ? 1 : p.streamCount === 2 || P.streams > .4 ? 2 : 1).map(q => ({ R0: 2.25 + 1.15 * r(840 + q, 0), span: .55 * (2.35 + 1.45 * r(840 + q, 1)), a0: 2 * Math.PI * r(840 + q, 2), tilt: .28 + .55 * r(840 + q, 3), mu: Math.cbrt(10 ** (-4.1 + 1.15 * r(840 + q, 4))) })) : [],
    tail: { a1: 2 * Math.PI * r(920, 0), from: 2.05, reach: 2.95, sweep: 1.65 * ctx.winding, up: .55, lift: .27 },
  };
  return V;
}

function companionsOf(ctx: GalaxyStructureContext, sheets: FirstSheets) {
  const p = ctx.params, much = Math.min(1, Math.max(0, p.companions ?? 0)), n = [1e-3, .22, .5].filter(v => much > v).length, r = (s: number, k: number) => randF32(p.seed, STREAM_PHOTO_VARIATION, 950 + s, k);
  return ownCatalogue(withDefaults({ field: 0, fgstars: 0, skyAuto: 1, companions: n ? (n - 1) / 3 + .06 : 0 }), 1, { fgstars: 0, companions: sheets.sketches.companions?.n ?? 0 }, p.seed >>> 0).companions.map((c, s) => { const far = 3.2 + 1.8 * r(s, 0), a = 2 * Math.PI * r(s, 1); return { ...c, w: [far * Math.cos(a), far * Math.sin(a), (r(s, 2) - .5) * 1.6] as Vec3 }; });
}
const SHELL_STARS = 6000;
function shellsOf(ctx: GalaxyStructureContext): CpuShells | undefined {
  const p = ctx.params, much = Math.min(1, Math.max(0, p.tidalShells ?? 0)) ** .65; if (much < .05 || ctx.placedPopulations) return;
  const sim = new CpuShells({ seed: p.seed >>> 0, shellTime: p.shellTime ?? 68, shellStars: Math.round(SHELL_STARS * much), shellAxis: p.shellAxisDeg ?? 28, auto: 1 }); sim.run(); return sim;
}
export const starScene = (ctx: GalaxyStructureContext) => ctx.params.subjectMode === 'star' || ctx.params.subjectMode === 'artefact';
export function firstScene(ctx: GalaxyStructureContext, sheets: FirstSheets): FirstScene {
  if (starScene(ctx)) return { placed: { pens: [], stamps: [] }, ribbons: [], hatches: [], gaps: { points: [], reach: 0, share: 0, lines: [], width: 0, often: 0 } };
  const P = firstParams(ctx), V = firstVariation(ctx, P, sheets), c = Math.cos(ctx.barAngleRad), s = Math.sin(ctx.barAngleRad), w = ctx.winding;
  const place = ([x, y, z]: Vec3): Vec3 => { const Y = w * y, X = c * x - s * Y, Q = s * x + c * Y; return [X, Q, z + evalYoungMidplaneZ(ctx, Math.hypot(X, Q), Math.atan2(Q, X), X, Q)]; };
  const free = new Set<Curve['role']>(['jet', 'stream', 'tail', 'shell']), lay = (list: Curve[]) => list.filter(q => q.pts.length > 1).map((q, i): Ribbon => ({ at: Float32Array.from(q.pts.flatMap(p => free.has(q.role) ? p : place(p))), id: name(P.seed, 700, i), k: q.k, w: q.w, a: q.a, role: q.role, taper: q.taper, stretch: q.stretch }));
  const hatches = (L: DustLanes) => L.hatches.map((h): Hatch => ({ ...h, a: place(h.a), b: place(h.b), offN: w * h.offN, dAng: w * h.dAng }));
  const face = curves(P, V, sheets.strokes, 0), limbs: LimbGroup[] = [], fallen = shellsOf(ctx), shells = fallen ? shellCurves(fallen.arcs, fallen.p, sheets.strokes, undefined, true, limbs) : [], placed = placedDrawings(P, V, metaOf(sheets), place, companionsOf(ctx, sheets)), L = dustLanes(P, V, sheets.penlines, 0);
  if (fallen) for (const q of shellDots(fallen, V.dotPool)) placed.stamps.push(loose('base', q.at, dotWidth(sheets.dots.size[q.tile] ?? 8, .85), q.tile, q.rot));
  return { placed, ribbons: [...lay(face), ...lay(shells).map((s, i) => { const g = limbs.find(g => i >= g.first && i < g.first + 3); return { ...s, id: name(P.seed, 720, i), ...(g && { limb: { pts: g.pts, q: i - g.first } }) }; })], hatches: hatches(L),
    gaps: { points: L.pts.map(place), reach: L.laneR / UNIT_SCALE, share: P.barEnds > 0 && P.bar > .05 ? 0.6 : .7, lines: L.lines.map(l => l.map(place)), width: (4 + 5 * P.dustLines) / UNIT_SCALE, often: .9 * P.dustLines } };
}
export function spikeTile(sheets: FirstSheets) { const near = (i: number) => Math.abs(sheets.dots.size[i]! - 23.41) + Number(sheets.dots.src[i] !== 'DOT-3') * 1e3; return sheets.dots.size.reduce((best, _, i) => near(i) < near(best) ? i : best, 0); }
export class FirstSky {
  readonly key: string; private readonly cat: SkyCatalogue; private readonly items: ReturnType<typeof skyItems>; private readonly V: Variation; private readonly P: Params; private readonly meta: ReturnType<typeof metaOf>; private readonly pool: Uint32Array; private readonly spike: number;
  constructor(p: ProceduralGalaxyParams, field: number, sheets: FirstSheets, private readonly fill: readonly number[]) {
    this.key = FirstSky.keyOf(p, field); this.meta = metaOf(sheets); this.P = withDefaults({ seed: p.seed >>> 0, field, fgstars: .3, companions: 0, skyAuto: 1, skyLit: 1, depthAuto: 1, bulge: Math.min(1, p.bulge), sersicN: p.bulge >= .95 ? p.sersicN : 0 }); this.V = makeVariation(this.P, this.meta); this.items = skyItems(this.meta); this.cat = ownCatalogue(this.P, this.items.length, { fgstars: 1, companions: 0 }, this.P.seed, this.items.map(q => q.kind));
    this.pool = Uint32Array.from([...this.V.knotPool.slice(0, KNOT_POOL), ...this.V.dotPool]); this.spike = spikeTile(sheets);
  }
  static keyOf(p: ProceduralGalaxyParams, field: number) { return [p.seed >>> 0, field, p.bulge, p.sersicN].join(); }
  view(eye: Eye): Placed {
    const { V, meta } = this, out: Placed = { pens: [], stamps: [] }, lay = layer(out, this.P, V, meta, p => p), page = { board: 'page' as const, centre: [0, 0, 0] as Vec3, normal: [0, 0, 0] as Vec3, least: 1 }, turned = (a: number, l: number, w: number) => ({ u: [l * Math.cos(a), l * Math.sin(a), 0] as Vec3, v: [-w * Math.sin(a), w * Math.cos(a), 0] as Vec3 });
    const M = skyMarks({ eye, cat: this.cat, items: this.items, key: this.P.seed, thin: 1 + 2 * this.P.bulge, massive: this.P.bulge > .5 || this.P.sersicN > 0, pool: this.pool, dotBase: Float32Array.from(meta.dots.size, s => dotWidth(s)), wobble: 0, noise: packNoise() });
    for (let i = 0; i < M.dots.length; i += 5) { const [x, y, tile, wide, a] = M.dots.slice(i, i + 5) as [number, number, number, number, number]; out.stamps.push({ ...page, group: 'base', fades: false, alpha: 1, at: [x, y, 0], ...turned(a, 1, 1), sheet: 'dots', tile, wide, grow: 0 }); }
    for (const r of M.rows) { const q = this.items[r.item]!; lay({ atlas: q.sheet, tile: q.tile, x: PLATE / 2 + r.x, y: PLATE / 2 + r.y, m: r.m, ps: r.ps, alpha: 1 }, 'base', page); }
    const full = 23.41 / 32 / (this.fill[this.spike] ?? 23.41 / 32); for (let i = 0; i < M.stars.length; i += 6) { const [x, y, a, l, w, alpha] = M.stars.slice(i, i + 6) as [number, number, number, number, number, number]; out.stamps.push({ ...page, group: 'base', fades: false, alpha, at: [x, y, 0], ...turned(a, l * full, w * full), sheet: 'dots', tile: this.spike, wide: 0, grow: -1 }); }
    return out;
  }
}
export function crossings(ctx: GalaxyStructureContext, sheets: FirstSheets): Placed { const P = firstParams(ctx), meta = metaOf(sheets), V = makeVariation(P, meta), out: Placed = { pens: [], stamps: [] }; out.stamps.push(...lensStamps(ctx.params, V, meta, layer(out, P, V, meta, p => p))); return out; }
export function standsBack(g: FirstScene['gaps'], x: number, y: number, id: number): boolean {
  if (g.lines.length && unit(id, 60) < g.often) for (const l of g.lines) for (let i = 0; i + 1 < l.length; i++) { const [ax, ay] = l[i]!, vx = l[i + 1]![0] - ax, vy = l[i + 1]![1] - ay, t = Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1))); if (Math.hypot(ax + t * vx - x, ay + t * vy - y) < g.width) return true; }
  return g.points.length > 0 && unit(id, 61) < g.share && g.points.some(q => (q[0] - x) ** 2 + (q[1] - y) ** 2 < g.reach ** 2);
}
