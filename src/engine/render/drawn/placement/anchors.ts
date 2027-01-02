import { youngGroups } from '../../../../makers/cosmos/galaxy/physics/stars/young';
import { evalSpiralKinematics, evalYoungMidplaneZ, barTipRadius, spiralArmAngleAtR, type GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import { newMapSample } from '../../../../makers/cosmos/galaxy/scene/deformation';
import {
  galaxyPlaceSource, mapStellarPlace, sampleGalaxyPlace, stellarComponentModel, subjectStarPlaces,
  type DrawnGalaxyInput,
} from '../../../../makers/cosmos/galaxy/scene/stellar/places';
import { name, noise1, unit } from './chance';
import { evenOrder, faces, reachOf } from './order';
import { pencilPaths } from '../marks/paths';
import { isAccepted } from '../../../../makers/cosmos/galaxy/generator';
import { dealtTo, FIRST, firstDot } from '../lines/dots';
import { crossings, firstScene, standsBack, starScene, type FirstScene, type FirstSheets } from '../lines/galaxy/scene';
import { sceneLines } from '../lines/galaxy/tide';

const gauss = (n: number, lane: number) => Math.sqrt(-2 * Math.log(unit(n, lane))) * Math.cos(2 * Math.PI * unit(n, lane + 1));
export interface Anchors {
  n: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  rank: Float32Array;
  big: Float32Array;
  heat: Uint8Array;
  id: Uint32Array;
  part: Uint8Array;
  stands?: Uint8Array }
export type Points = Omit<Anchors, 'n' | 'rank'> & { n: number };
export function points(p: ProceduralGalaxyParams, g: DrawnGalaxyInput, n: number, seed: number): Points {
  const source = galaxyPlaceSource(g), ctx = source.ctx, alone = !ctx.placedPopulations;
  const out = { n: 0, x: [] as number[], y: [] as number[], z: [] as number[], big: [] as number[], heat: [] as number[], id: [] as number[], part: [] as number[] };
  if (starScene(ctx)) {
    const places = subjectStarPlaces(p), big = Math.ceil(n * 1.9);
    for (let q = 0; q < big; q++) {
      const id = name(p.seed >>> 0, 10, q, seed);
      if (unit(id, 15) > .53) continue;
      const at = places[q % places.length]!;
      out.part.push(4);
      out.x.push(at[0] + .001 * gauss(id, 1));
      out.y.push(at[1] + .001 * gauss(id, 3));
      out.z.push(at[2] + .001 * gauss(id, 5));
      out.id.push(id);
      out.big.push(0);
      out.heat.push(Math.min(10, Math.max(0, Math.round(5 + 3 * (unit(id, 9) - .5)))));
    }
    return {
      n: out.x.length,
      x: Float32Array.from(out.x), y: Float32Array.from(out.y), z: Float32Array.from(out.z),
      big: Float32Array.from(out.big), heat: Uint8Array.from(out.heat), id: Uint32Array.from(out.id), part: Uint8Array.from(out.part),
    };
  }
  const young = alone ? (ctx.young && ctx.youngStars ? { rows: ctx.young, stars: ctx.youngStars } : youngGroups(ctx)) : undefined;
  const models = source.parts.map(part => ({ ...part, model: stellarComponentModel(part.ctx) }));
  const totalWeight = models.reduce((s, m) => s + m.weight, 0);
  const nY = young ? Math.round(n * Math.min(.45, .45 * (p.knots ?? .5) / .4)) : 0, nO = n - nY, big = Math.ceil(nO * 1.9);
  const smp = newMapSample();
  let gi = 0, run = 0;
  for (let q = 0; q < big; q++) {
    const want = (q + .5) / big * totalWeight;
    while (gi < models.length - 1 && run + models[gi]!.weight < want) { run += models[gi]!.weight; gi++; }
    const entry = models[gi]!;
    const id = name(p.seed >>> 0, gi, q, seed);
    const keep = unit(id, 15);
    const raw = sampleGalaxyPlace(
      entry.model, unit(id, 1), unit(id, 2), unit(id, 3), unit(id, 4), keep,
      gauss(id, 5), gauss(id, 7), gauss(id, 9), q, alone,
    );
    if (!raw) continue;
    if ((raw.part !== 4 || !alone) && keep > .53) continue;
    const placed = mapStellarPlace(entry.map, raw, smp), r = Math.hypot(placed.x, placed.y);
    out.part.push(placed.part);
    out.x.push(placed.x);
    out.y.push(placed.y);
    out.z.push(placed.z);
    out.id.push(id);
    out.big.push(placed.big);
    out.heat.push(placed.big === 2 ? 11 + Math.floor(3 * unit(id, 11)) : placed.big === 1 ? 8 + Math.floor(3 * unit(id, 11)) : Math.min(
      10,
      Math.max(0, Math.round((placed.part < 3 ? 2 : 3.2 + 1.5 * Math.min(r, 2.5)) + 3 * (unit(id, 11) - .5)))
    ));
  }
  if (young && nY) {
    const R = young.rows, m = R.length / 5;
    let i = 0, runY = 0, k = 0;
    const l = (idx: number) => .5 * (R[5 * idx + 3]! + R[5 * idx + 4]!);
    for (let q = 0; q < nY; q++) {
      const want = (q + .5) / nY;
      while (i < m - 1 && runY + l(i) < want) { runY += l(i); i++; k = 0; }
      const id = name(i, 5, k++, seed), knot = R[5 * i + 3]! > 0;
      out.part.push(5);
      out.x.push(R[5 * i]! + R[5 * i + 2]! * gauss(id, 1));
      out.y.push(R[5 * i + 1]! + R[5 * i + 2]! * gauss(id, 3));
      out.z.push(young.stars[2 * i + 1]!);
      out.id.push(id);
      out.big.push(knot ? 1 : 0);
      out.heat.push(knot && unit(id, 8) < .3 ? 11 + Math.floor(3 * unit(id, 9)) : 7 + Math.floor(4 * unit(id, 9)));
    }
  }
  const N = out.x.length;
  return {
    n: N,
    x: Float32Array.from(out.x),
    y: Float32Array.from(out.y),
    z: Float32Array.from(out.z),
    big: Float32Array.from(out.big),
    heat: Uint8Array.from(out.heat),
    id: Uint32Array.from(out.id),
    part: Uint8Array.from(out.part) };
}


export interface Strand { at: Float32Array; id: number; order: number; weight: number; lane: boolean; mass?: boolean; heart?: boolean }
export interface DrawnScene {
  anchors: Anchors;
  face: Uint16Array;
  star: Uint16Array;
  strands: Strand[];
  first?: FirstScene;
  back?: Uint8Array;
  laid?: Float32Array;
  sides: Strand[];
  oil?: import('../marks/coats').OilRecords;
  pencil?: import('../marks/paths').PencilPaths }

export function strands(ctx: GalaxyStructureContext): Strand[] {
  const p = ctx.params, out: Strand[] = [], arms = ctx.placedPopulations || p.armStrength < .05 || p.flocc > .75 || p.irregularMode ? 0 : Math.min(p.arms, ctx.arms.length), M = 72;
  for (let k = 0; k < arms; k++) { const r0 = p.bar > .3 ? barTipRadius(ctx) : .22, r1 = Math.min(ctx.arms[k]!.rMax, 2.7); if (r1 <= r0) continue;
    const joined = (at: Float32Array, first: boolean) => {
      if (!first || p.bar <= .3) return at;
      const tip = Math.atan2(at[1]!, at[0]!), t = p.barAngleDeg * Math.PI / 180, flip = Math.cos(tip - t) < 0 ? -1 : 1, J = 9, more = new Float32Array(at.length + 3 * J);
      for (let i = 0; i < J; i++) {
        const f = i / J, q = f * f, u = flip * p.barLen * (.72 + .3 * f);
        more.set([u * Math.cos(t) * (1 - q) + at[0]! * q, u * Math.sin(t) * (1 - q) + at[1]! * q, at[2]! * q], 3 * i);
      }
      more.set(at, 3 * J);
      return more;
    };
    const lay = (id: number, a: number, b: number, side: number, order: number, weight: number, lane: boolean, f0 = false) => {
      const at = new Float32Array(3 * M);
      for (let i = 0; i < M; i++) {
        const q = a + (b - a) * i / (M - 1),
          r = r0 * (r1 / r0) ** q,
          th = spiralArmAngleAtR(ctx, k, r) + (lane ? evalSpiralKinematics(ctx, r).dustPhaseRad : 0) + (side * .06 * (1 + .6 * q) + .034 * noise1(id, 5 * q)) / Math.max(r, .2),
          x = r * Math.cos(th),
          y = r * Math.sin(th);
        at.set([x, y, evalYoungMidplaneZ(ctx, r, Math.atan2(y, x), x, y)], 3 * i);
      }
      out.push({ at: joined(at, f0), id, order, weight, lane });
    };
    for (let f = 0; f < 8; f++) {
      const id = name(900 + k, f, 3), a = f ? unit(id, 3) * .62 : 0;
      if (f === 1) lay(id, .04 + .2 * unit(id, 3), .5 + .3 * unit(id, 4), .22, .03, 2.6, false); else lay(
        id,
        a,
        f ? Math.min(1, a + .22 + .38 * unit(id, 4)) : 1,
        f ? (unit(id, 1) + unit(id, 2) - 1) * 2.4 : 0,
        f / 8 * .6,
        f ? .9 + .8 * unit(id, 7) : 3.2,
        false,
        !f
      );
    }
    for (let f = 0; f < 9; f++) {
      const id = name(950 + k, f, 4), a = (f + .6 * unit(id, 3)) / 9 * .9;
      lay(id, a, Math.min(1, a + .05 + .06 * unit(id, 4)), (unit(id, 1) - .5) * .9, .25 + .4 * unit(id, 5), .8 + .4 * unit(id, 7), true);
    } }
  if (ctx.placedPopulations || p.irregularMode) return out;
  if (p.bulge > .05) {
    const n = 420, R = .16 + .2 * Math.min(1.2, p.bulgeSize ?? .5), at = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { const f = i / (n - 1), a = 6.283185 * 17 * f, r = R * Math.sqrt(f) * (1 + .16 * noise1(77, a / 1.9));
    at.set([r * Math.cos(a), r * Math.sin(a) * .92, 0], 3 * i); }
    out.push({ at, id: name(990, 1), order: 0, weight: 2.6, lane: false, mass: true, heart: true });
  }
  if (p.bar > .3) for (let k = 0; k < 420; k++) { const id = name(991, k),
    g = gauss(id, 1),
    a = (2 * unit(id, 3) - 1) * (1.02 - .12 * unit(id, 6)),
    run = .05 + .11 * unit(id, 4),
    tilt = .5 * (unit(id, 7) - .5),
    t = p.barAngleDeg * Math.PI / 180,
    c = Math.cos(t),
    s = Math.sin(t),
    at = new Float32Array(18);
    for (let i = 0; i < 6; i++) {
      const f = i / 5 - .5, q = a + run * f, u = q * p.barLen, v = p.barLen * (.075 * g * (1.15 - .35 * Math.abs(a)) + run * f * tilt);
      at.set([c * u - s * v, s * u + c * v, 0], 3 * i);
    }
    out.push({ at, id, order: .02 + .5 * k / 420, weight: .7 + 1.3 * unit(id, 5) * (1 - .5 * Math.abs(a)), lane: false, mass: true }); }
  return out;
}

export function sides(ctx: GalaxyStructureContext, lines: Strand[]): Strand[] {
  const out: Strand[] = [], M = 24; if (ctx.placedPopulations) return out;
  for (let k = 0; k < 130; k++) {
    const id = name(1300, k), r = .12 + 2.1 * unit(id, 1) ** 1.35, a0 = 6.283185 * unit(id, 2), wide = .45 + .7 * unit(id, 3), at = new Float32Array(3 * M);
    for (let i = 0; i < M; i++) { const a = a0 + wide * i / (M - 1); at.set([r * Math.cos(a), r * Math.sin(a), 0], 3 * i); }
    out.push({ at, id, order: unit(id, 4), weight: 12 + 14 * unit(id, 5), lane: true });
  }
  for (const s of lines) if (!s.mass && !s.lane && s.order > 0) {
    const n = s.at.length / 3, at = new Float32Array(3 * M);
    for (let i = 0; i < M; i++) { const j = Math.round(i / (M - 1) * (n - 1)); at.set(s.at.subarray(3 * j, 3 * j + 3), 3 * i); }
    out.push({ at, id: name(s.id, 13), order: s.order, weight: 13 + 12 * unit(s.id, 5), lane: false });
  }
  return out;
}

const FIELD = { marks: 9500, long: .93, step: .25, end: 4.5 } as const;
export function starField(ctx: GalaxyStructureContext, P: Pick<Points, 'n' | 'x' | 'y' | 'part' | 'id'>): Uint8Array | undefined {
  const p = ctx.params;
  if (ctx.placedPopulations || p.irregularMode || p.bulge >= .95 || starScene(ctx)) return;
  const { marks, long, step, end } = FIELD,
    bins = end / step,
    have = new Float64Array(bins),
    at = (i: number) => Math.floor(Math.hypot(P.x[i]!, P.y[i]!) / step),
    within = (r: number) => 1 - (1 + r / long) * Math.exp(-r / long),
    out = new Uint8Array(P.n);
  for (let i = 0; i < P.n; i++) if (P.part[i] === 4 && at(i) < bins) have[at(i)]!++;
  for (let i = 0; i < P.n; i++) {
    const b = at(i);
    if (P.part[i] === 4 && b < bins && unit(P.id[i]!, 90) * have[b]! < marks * (1 - p.bulge) * (within((b + 1) * step) - within(b * step)) / within(end)) out[i] = 1;
  }
  return out;
}

export function drawnScene(g: DrawnGalaxyInput, n: number, small: number, starDrawings: number, sheets?: FirstSheets): DrawnScene {
  const source = galaxyPlaceSource(g), ctx = source.ctx, p = ctx.params;
  const P = points(p, { structureCtx: ctx, galaxies: source.parts }, n, p.seed);
  let far = 1;
  for (let i = 0; i < P.n; i += 7) far = Math.max(far, Math.min(24, Math.hypot(P.x[i]!, P.y[i]!)));
  const rank = evenOrder(P.x, P.y, reachOf(P.x, P.y, far, 400), p.seed), anchors: Anchors = { ...P, rank, stands: starField(ctx, P) };
  const first = sheets && (ctx.placedPopulations ? sceneLines(p, source.parts.map(x => x.ctx), sheets, isAccepted(p)) : firstScene(ctx, sheets)),
    back = first && Uint8Array.from({ length: P.n }, (_, i) => Number(starScene(ctx) || Math.abs(P.z[i]!) < .12 && standsBack(first.gaps, P.x[i]!, P.y[i]!, P.id[i]!)));
  if (first) { const more = crossings(ctx, sheets!); for (const q of more.stamps) first.placed.stamps.push(q); first.placed.pens.push(...more.pens); }
  const lines = (starScene(ctx) ? [] : strands(ctx)).sort((a, b) => Number(a.mass ?? false) - Number(b.mass ?? false));
  const face = faces(P.x, P.y, rank, .32, small, 9),
    laid = sheets && new Float32Array(2 * P.n),
    share = FIRST.marks / dealtTo(p);
  if (laid) for (let i = 0; i < P.n; i++) {
    const q = firstDot(P.id[i]!, Math.min(4, P.part[i]!), P.part[i] === 5, Math.hypot(P.x[i]!, P.y[i]!), sheets!.dots.size[face[i]!] ?? 8, p.knots ?? .35);
    laid[2 * i] = q.size;
    laid[2 * i + 1] = q.form + Math.min(q.order * share, .999999);
  }
  return {
    anchors,
    sides: starScene(ctx) ? [] : sides(ctx, lines),
    face,
    star: faces(P.x, P.y, rank, .9, starDrawings, 10),
    strands: lines,
    ...(first && { first, back, laid }),
    pencil: pencilPaths(ctx) };
}
