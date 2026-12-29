/** What marks hang from: points and lines in the galaxy's own frame, made once from the engine's records and arm law. Nothing here looks at a picture. */
import { sourceSeedIndex } from '../../makers/galaxy/subsystems/points';
import type { generateGalaxyScene } from '../../makers/galaxy/procedural';
import { youngGroups } from '../../makers/galaxy/physics/young-stars';
import { evalSpiralKinematics, evalSpiralPotentialResponse, evalYoungMidplaneZ, barTipRadius, spiralArmAngleAtR } from '../../makers/galaxy/subsystems/galaxy-field';
import { Word, metaArchetype, metaComponent, type ProceduralGalaxyParams } from '../../makers/galaxy/types';
import { name, noise1, unit } from './chance';
import { evenOrder, faces, reachOf } from './order';
import { pencilPaths } from './pencil';
import { isAccepted } from '../../makers/galaxy/generator';
import { dealtTo, FIRST, firstDot } from './first/dots';
import { crossings, firstScene, standsBack, starScene, type FirstScene, type FirstSheets } from './first/scene';
import { sceneLines } from './first/tide';

const gauss = (n: number, lane: number) => Math.sqrt(-2 * Math.log(unit(n, lane))) * Math.cos(2 * Math.PI * unit(n, lane + 1));
/** Anchors: n points drawn from the records' light. `heat` 0 to 10 on the star ramp, 11 and up for nebulae. */
export interface Anchors { n: number; x: Float32Array; y: Float32Array; z: Float32Array; rank: Float32Array; big: Float32Array; heat: Uint8Array; id: Uint32Array; /** Which part of the galaxy: 0 bulge, 1 halo, 2 bar, 3 ring, 4 disc, 5 young groups. */ part: Uint8Array; /** The star field: these stand whatever the picture shows there. */ stands?: Uint8Array }
export type Points = Omit<Anchors, 'n' | 'rank'> & { n: number };
/** The records' light cut into n equal shares, one point to each. Old disc light is gathered by the engine's own arm response; young light sits on the engine's young groups. */
export function points(p: ProceduralGalaxyParams, g: ReturnType<typeof generateGalaxyScene>, n: number, seed: number): Points {
  const s = g.sources, w = new Uint32Array(s.buffer), ctx = g.structureCtx, L = new Float64Array(g.count), alone = !ctx.placedPopulations, young = alone ? youngGroups(ctx) : undefined; let sum = 0;
  for (let i = 0; i < g.count; i++) { const o = i * 16, m = w[o + Word.meta]!, a = s[o + Word.log_amp]!, c = metaComponent(m); if (c === 7 || c === 10) continue; L[i] = (a > 20 ? a : Math.log1p(Math.exp(a))) * (metaArchetype(m) === 2 ? 3 : 1); sum += L[i]!; }
  // A colour picture shows young light stronger than its share in red: 45 % of what is drawn, when the galaxy forms stars as ours.
  // A placed or torn galaxy has no groups of its own frame: its records carry everything.
  const nY = young ? Math.round(n * Math.min(.45, .45 * (p.knots ?? .5) / .4)) : 0, nO = n - nY, big = Math.ceil(nO * 1.9), out = { n: 0, x: [] as number[], y: [] as number[], z: [] as number[], big: [] as number[], heat: [] as number[], id: [] as number[], part: [] as number[] };
  let i = 0, run = 0, k = 0, kept = 0; const arm = Math.min(1.6, 1.1 + 1.2 * (p.armStrength ?? .5));
  for (let q = 0; q < big; q++) { const want = (q + .5) / big * sum; while (i < g.count - 1 && run + L[i]! < want) { run += L[i]!; i++; k = 0; }
    const o = i * 16, id = name(w[o + Word.seed_id]!, sourceSeedIndex(i, g.seedOffsets), k++, seed), m = w[o + Word.meta]!, comp = metaComponent(m), arch = metaArchetype(m), a = [gauss(id, 1) * s[o + 4]!, gauss(id, 3) * s[o + 5]!, gauss(id, 5) * s[o + 6]!], [x, y, z, t] = [s[o + 8]!, s[o + 9]!, s[o + 10]!, s[o + 11]!];
    const c = [2 * (y * a[2]! - z * a[1]!), 2 * (z * a[0]! - x * a[2]!), 2 * (x * a[1]! - y * a[0]!)];
    const X = s[o]! + a[0]! + t * c[0]! + y * c[2]! - z * c[1]!, Y = s[o + 1]! + a[1]! + t * c[1]! + z * c[0]! - x * c[2]!, Z = s[o + 2]! + a[2]! + t * c[2]! + x * c[1]! - y * c[0]!, r = Math.hypot(X, Y);
    if (alone && comp === 4 && arch === 6) { const pull = (.28 + arm * evalSpiralPotentialResponse(ctx, r, Math.atan2(Y, X))) / (.28 + arm) * 1.5; if (unit(id, 15) > pull) continue; } else if (unit(id, 15) > .53) continue;
    kept++; out.part.push(arch === 3 || arch === 2 ? 5 : Math.min(comp, 4)); out.x.push(X); out.y.push(Y); out.z.push(Z); out.id.push(id); out.big.push(arch === 3 ? 1 : arch === 2 ? 2 : 0);
    out.heat.push(arch === 2 ? 11 + Math.floor(3 * unit(id, 9)) : arch === 3 ? 8 + Math.floor(3 * unit(id, 9)) : Math.min(10, Math.max(0, Math.round((comp < 3 ? 2 : 3.2 + 1.5 * Math.min(r, 2.5)) + 3 * (unit(id, 9) - .5))))); }
  if (young && nY) { const R = young.rows, m = R.length / 5; let i = 0, run = 0, k = 0; const l = (i: number) => .5 * (R[5 * i + 3]! + R[5 * i + 4]!);
    for (let q = 0; q < nY; q++) { const want = (q + .5) / nY; while (i < m - 1 && run + l(i) < want) { run += l(i); i++; k = 0; } const id = name(i, 5, k++, seed), knot = R[5 * i + 3]! > 0;
      out.part.push(5); out.x.push(R[5 * i]! + R[5 * i + 2]! * gauss(id, 1)); out.y.push(R[5 * i + 1]! + R[5 * i + 2]! * gauss(id, 3)); out.z.push(young.stars[2 * i + 1]!); out.id.push(id); out.big.push(knot ? 1 : 0); out.heat.push(knot && unit(id, 8) < .3 ? 11 + Math.floor(3 * unit(id, 9)) : 7 + Math.floor(4 * unit(id, 9))); } }
  const N = out.x.length; return { n: N, x: Float32Array.from(out.x), y: Float32Array.from(out.y), z: Float32Array.from(out.z), big: Float32Array.from(out.big), heat: Uint8Array.from(out.heat), id: Uint32Array.from(out.id), part: Uint8Array.from(out.part) };
}


/** One line of the pen in space: m points, its place in the order (0 is always there), its weight, and whether it is an arm's ridge or its dust lane. */
export interface Strand { at: Float32Array; id: number; order: number; weight: number; lane: boolean; /** Fills the heart or the bar: left out where lines stand for light. */ mass?: boolean; /** The heart: a drawn core takes its place. */ heart?: boolean }
export interface DrawnScene { anchors: Anchors; face: Uint16Array; star: Uint16Array; strands: Strand[]; /** The first engine's line work on this galaxy: the owner's scanned strokes, beads and hatching (engine/drawn/first/scene.ts), and which anchors stand back beside its lanes. */ first?: FirstScene; back?: Uint8Array; /** The first engine's dot for each anchor: size on a page of 800, and its form plus its place among all (engine/drawn/first/dots.ts). */ laid?: Float32Array; /** The side of the stick, for dry media: `weight` is its width in pixels. */ sides: Strand[]; /** Strokes of oil, ready for the card (oil.ts). */ oil?: import('./oil').OilRecords; /** Strokes of a pencil illustration (pencil.ts). */ pencil?: import('./pencil').PencilPaths }

/** Arms as a hand puts them down: one long line that is always there, others beside it that come where the arm is bright, and short ones along the dust lane. */
export function strands(ctx: ReturnType<typeof generateGalaxyScene>['structureCtx']): Strand[] {
  const p = ctx.params, out: Strand[] = [], arms = ctx.placedPopulations || p.armStrength < .05 || p.flocc > .75 || p.irregularMode ? 0 : Math.min(p.arms, ctx.arms.length), M = 72;
  for (let k = 0; k < arms; k++) { const r0 = p.bar > .3 ? barTipRadius(ctx) : .22, r1 = Math.min(ctx.arms[k]!.rMax, 2.7); if (r1 <= r0) continue;
    // In a barred galaxy the arm leaves the end of the bar: its line begins on the bar and bends over.
    const joined = (at: Float32Array, first: boolean) => { if (!first || p.bar <= .3) return at; const tip = Math.atan2(at[1]!, at[0]!), t = p.barAngleDeg * Math.PI / 180, flip = Math.cos(tip - t) < 0 ? -1 : 1, J = 9, more = new Float32Array(at.length + 3 * J); for (let i = 0; i < J; i++) { const f = i / J, q = f * f, u = flip * p.barLen * (.72 + .3 * f); more.set([u * Math.cos(t) * (1 - q) + at[0]! * q, u * Math.sin(t) * (1 - q) + at[1]! * q, at[2]! * q], 3 * i); } more.set(at, 3 * J); return more; };
    const lay = (id: number, a: number, b: number, side: number, order: number, weight: number, lane: boolean, f0 = false) => { const at = new Float32Array(3 * M); for (let i = 0; i < M; i++) { const q = a + (b - a) * i / (M - 1), r = r0 * (r1 / r0) ** q, th = spiralArmAngleAtR(ctx, k, r) + (lane ? evalSpiralKinematics(ctx, r).dustPhaseRad : 0) + (side * .06 * (1 + .6 * q) + .034 * noise1(id, 5 * q)) / Math.max(r, .2), x = r * Math.cos(th), y = r * Math.sin(th); at.set([x, y, evalYoungMidplaneZ(ctx, r, Math.atan2(y, x), x, y)], 3 * i); } out.push({ at: joined(at, f0), id, order, weight, lane }); };
    // One bold line that is always there, gone over a second time for part of its way; the fine ones keep it company.
    for (let f = 0; f < 8; f++) { const id = name(900 + k, f, 3), a = f ? unit(id, 3) * .62 : 0; if (f === 1) lay(id, .04 + .2 * unit(id, 3), .5 + .3 * unit(id, 4), .22, .03, 2.6, false); else lay(id, a, f ? Math.min(1, a + .22 + .38 * unit(id, 4)) : 1, f ? (unit(id, 1) + unit(id, 2) - 1) * 2.4 : 0, f / 8 * .6, f ? .9 + .8 * unit(id, 7) : 3.2, false, !f); }
    for (let f = 0; f < 9; f++) { const id = name(950 + k, f, 4), a = (f + .6 * unit(id, 3)) / 9 * .9; lay(id, a, Math.min(1, a + .05 + .06 * unit(id, 4)), (unit(id, 1) - .5) * .9, .25 + .4 * unit(id, 5), .8 + .4 * unit(id, 7), true); } }
  if (ctx.placedPopulations || p.irregularMode) return out;
  // The heart: one scribble round and round until it is black, wandering a little, as the owner fills a core.
  if (p.bulge > .05) { const n = 420, R = .16 + .2 * Math.min(1.2, p.bulgeSize ?? .5), at = new Float32Array(3 * n); for (let i = 0; i < n; i++) { const f = i / (n - 1), a = 6.283185 * 17 * f, r = R * Math.sqrt(f) * (1 + .16 * noise1(77, a / 1.9)); at.set([r * Math.cos(a), r * Math.sin(a) * .92, 0], 3 * i); } out.push({ at, id: name(990, 1), order: 0, weight: 2.6, lane: false, mass: true, heart: true }); }
  // The bar: short dashes along it, thicker towards the middle, bending into the arms.
  if (p.bar > .3) for (let k = 0; k < 420; k++) { const id = name(991, k), g = gauss(id, 1), a = (2 * unit(id, 3) - 1) * (1.02 - .12 * unit(id, 6)), run = .05 + .11 * unit(id, 4), tilt = .5 * (unit(id, 7) - .5), t = p.barAngleDeg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), at = new Float32Array(18);
    for (let i = 0; i < 6; i++) { const f = i / 5 - .5, q = a + run * f, u = q * p.barLen, v = p.barLen * (.075 * g * (1.15 - .35 * Math.abs(a)) + run * f * tilt); at.set([c * u - s * v, s * u + c * v, 0], 3 * i); } out.push({ at, id, order: .02 + .5 * k / 420, weight: .7 + 1.3 * unit(id, 5) * (1 - .5 * Math.abs(a)), lane: false, mass: true }); }
  return out;
}

/** Broad side strokes: arcs round the disc, along the way things turn, and some along each arm. */
export function sides(ctx: ReturnType<typeof generateGalaxyScene>['structureCtx'], lines: Strand[]): Strand[] {
  const out: Strand[] = [], M = 24; if (ctx.placedPopulations) return out;
  for (let k = 0; k < 130; k++) { const id = name(1300, k), r = .12 + 2.1 * unit(id, 1) ** 1.35, a0 = 6.283185 * unit(id, 2), wide = .45 + .7 * unit(id, 3), at = new Float32Array(3 * M); for (let i = 0; i < M; i++) { const a = a0 + wide * i / (M - 1); at.set([r * Math.cos(a), r * Math.sin(a), 0], 3 * i); } out.push({ at, id, order: unit(id, 4), weight: 12 + 14 * unit(id, 5), lane: true }); }
  for (const s of lines) if (!s.mass && !s.lane && s.order > 0) { const n = s.at.length / 3, at = new Float32Array(3 * M); for (let i = 0; i < M; i++) { const j = Math.round(i / (M - 1) * (n - 1)); at.set(s.at.subarray(3 * j, 3 * j + 3), 3 * i); } out.push({ at, id: name(s.id, 13), order: s.order, weight: 13 + 12 * unit(s.id, 5), lane: false }); }
  return out;
}

/** Dots of a disc's star field, and the disc they are dealt over: the first engine's page had 35 of its 100 dots beyond two scale lengths, where our light has a tenth (tools/drawn/by-radius.ts). */
const FIELD = { marks: 9500, long: .93, step: .25, end: 4.5 } as const;
/**
 * The star field of a disc: some of the old stars' places stand whatever the picture shows there, so many at each distance as a disc has stars. Light alone leaves the outer disc bare: it falls faster
 * than the stars do, and the faint part is where a hand still puts single dots. Such a place is drawn at any cutoff.
 */
export function starField(ctx: ReturnType<typeof generateGalaxyScene>['structureCtx'], P: Pick<Points, 'n' | 'x' | 'y' | 'part' | 'id'>): Uint8Array | undefined {
  const p = ctx.params; if (ctx.placedPopulations || p.irregularMode || p.bulge >= .95 || starScene(ctx)) return; const { marks, long, step, end } = FIELD, bins = end / step, have = new Float64Array(bins), at = (i: number) => Math.floor(Math.hypot(P.x[i]!, P.y[i]!) / step), within = (r: number) => 1 - (1 + r / long) * Math.exp(-r / long), out = new Uint8Array(P.n);
  for (let i = 0; i < P.n; i++) if (P.part[i] === 4 && at(i) < bins) have[at(i)]!++;
  for (let i = 0; i < P.n; i++) { const b = at(i); if (P.part[i] === 4 && b < bins && unit(P.id[i]!, 90) * have[b]! < marks * (1 - p.bulge) * (within((b + 1) * step) - within(b * step)) / within(end)) out[i] = 1; }
  return out;
}

export function drawnScene(g: ReturnType<typeof generateGalaxyScene>, n: number, small: number, starDrawings: number, sheets?: FirstSheets): DrawnScene {
  const p = g.structureCtx.params, P = points(p, g, n, p.seed); let far = 1; for (let i = 0; i < P.n; i += 7) far = Math.max(far, Math.min(24, Math.hypot(P.x[i]!, P.y[i]!)));
  const rank = evenOrder(P.x, P.y, reachOf(P.x, P.y, far, 400), p.seed), anchors: Anchors = { ...P, rank, stands: starField(g.structureCtx, P) };
  // Only the disc's own dots: those out of the plane by more than its thickness lie before or behind the lane.
  const ctx = g.structureCtx, first = sheets && (ctx.placedPopulations ? sceneLines(p, g.galaxies?.map(x => x.ctx) ?? [], sheets, isAccepted(p)) : firstScene(ctx, sheets)), back = first && Uint8Array.from({ length: P.n }, (_, i) => Number(starScene(ctx) || Math.abs(P.z[i]!) < .12 && standsBack(first.gaps, P.x[i]!, P.y[i]!, P.id[i]!)));
  if (first) { const more = crossings(ctx, sheets!); for (const q of more.stamps) first.placed.stamps.push(q); first.placed.pens.push(...more.pens); }
  const lines = (starScene(ctx) ? [] : strands(ctx)).sort((a, b) => Number(a.mass ?? false) - Number(b.mass ?? false));
  const face = faces(P.x, P.y, rank, .32, small, 9), laid = sheets && new Float32Array(2 * P.n), share = FIRST.marks / dealtTo(p); if (laid) for (let i = 0; i < P.n; i++) { const q = firstDot(P.id[i]!, Math.min(4, P.part[i]!), P.part[i] === 5, Math.hypot(P.x[i]!, P.y[i]!), sheets!.dots.size[face[i]!] ?? 8, p.knots ?? .35); laid[2 * i] = q.size; laid[2 * i + 1] = q.form + Math.min(q.order * share, .999999); }
  return { anchors, sides: starScene(ctx) ? [] : sides(ctx, lines), face, star: faces(P.x, P.y, rank, .9, starDrawings, 10), strands: lines, ...(first && { first, back, laid }), pencil: pencilPaths(g.structureCtx) };
}
