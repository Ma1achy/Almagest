import { basinAt } from '../net';
import { atOnce } from '../../../../../core/workers/steps';
import { positivePower } from '../../../../../core/math/det';
import { BoundedMap } from '../../../../../core/memory/cache';
import { CELLS, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { tape } from '../../../../../core/tape/writer';
import { add, dot, fbm, hidden, len, lost, mix, CREST_VARIANCE, NOISE_VARIANCE, sat, scale, shown, smooth, unit } from '../../../terrain/noise';
import { NEAR_WORDS, coursesAt } from './courses';
import { bankRiseM } from '../../../terrain/relief/bank';
import type { Sheet } from '../../land/ground/relief';
import { bentPlaceM, lakeEdgeM, lakeSeed, riverDepthM, riverHalfWidthM } from '../../../waters/rivers/inland';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { GLOBE_SIDE, VALLEY_M, BIN_SIDE, broad, cellOf, finerClimate, globe, keyOf, large, readAt, shape, type Air, type Globe, type Charter, type SettledCharter } from '../globe';
import { smoothAt, ventsNear, volcano } from '../crust';
import type { Planet } from '../record';

export interface Living { planet: Planet; radiusM: number; globe: Globe;   grown?: boolean }
export interface Forming { planet: Planet; radiusM: number; globe: Charter | SettledCharter; grown?: boolean }
export const airOf = ({ globe }: Living | Forming): Air | undefined => 'seasonal' in globe ? globe : globe.air;
const made = new BoundedMap<string, Globe>(2);
export const heldGlobes = () => made as ReadonlyMap<string, Globe>;
export function letGlobesGo(): void { made.clear(); }
export function globeOf(p: Planet, radiusM: number): Globe {
  return made.getOrMake(keyOf(p, radiusM), () => globe(p, radiusM));
}
export function hold(k: string, g: Globe): void { made.set(k, g); }
export const held = (p: Planet, radiusM: number): Globe | undefined => made.get(keyOf(p, radiusM));
const without = new Set<string>();
export const giveUp = (k: string) => { without.add(k); };
export const waitsForMap = (land: { planet?: Planet }, radiusM: number) => !!land.planet && !land.planet.giant && typeof Worker !== 'undefined' && !held(land.planet, radiusM) && !without.has(keyOf(land.planet, radiusM));
export interface MapNote { map: string; globe: Globe }
export function mapNote(land: { planet?: Planet }, radiusM: number): MapNote | null { const globe = land.planet && held(land.planet, radiusM); return globe ? { map: keyOf(land.planet!, radiusM), globe } : null; }
export const takeMap = (n: MapNote) => hold(n.map, n.globe);

export interface IncisedSheet extends LivingSheet { incisionM: Float32Array; flowM3S: Float32Array }
export interface LivingSheet extends Sheet { water: Float32Array; warm: Float32Array; rain: Float32Array; damp: Float32Array; crest: Float32Array; hiddenM?: Float32Array; spreadM?: Float32Array }
export const DEEP_M = 60;
// source: OURS, the share of a place that lies in a hollow shut from the sea, which runs to nought at the side of the last square with a shut corner
export const shutShare = ({ crust, shut }: Pick<Charter, 'crust' | 'shut'>, d: Vector3): number => crust && shut ? smooth(0, 0.25, readAt(shut, crust.n, d)) : 0;
// source: variance matching the 34 km folds measured in terrain/noise, with signed heights on both sides of the local mean
export const FOLD_AMPLITUDE = 0.72 * Math.sqrt(CREST_VARIANCE / NOISE_VARIANCE);
// source: MEASURED on 20,000 places, spread of the full octave sum relative to its relief scale
const CREST = 0.5;
const SLOPE = 0.6, RISE_M = 190, RISE_OVER_M = 1500, RISE_POWER = 1.35;
// source: ESTIMATE, the outer side of the ground that holds a lake grows steeper with the way down until it lies as steep as any other side
const DAM_SLOPE = 0.3, DAM_BENDS_PER_M = 3e-4, DAM_BENDS_M = (SLOPE - DAM_SLOPE) / DAM_BENDS_PER_M;
const damFallM = (outM: number): number => { const bentM = Math.min(outM, DAM_BENDS_M); return DAM_SLOPE * bentM + DAM_BENDS_PER_M / 2 * bentM * bentM + SLOPE * (outM - bentM); };
const plainM = (halfWidthM: number) => 260 + 5 * halfWidthM;
const valleyWidthM = (halfWidthM: number, deepM: number) => 2 * (halfWidthM + plainM(halfWidthM) + RISE_OVER_M * positivePower(Math.max(deepM, 0) / RISE_M, 1 / RISE_POWER));

const F = 5;
export const COARSE = 8;
export const smoothFields = (radiusM: number, texelM: number) => texelM * CELLS <= radiusM / 60;
const cubic = (t: number) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t];
function fields(w: Living | Forming, d: Vector3, o: Float64Array, i: number): void {
  const c = w.globe.crust, own = c && shape(c, w.planet, d);
  const l = own ? { land: own.h + (w.globe.lift ? smoothAt(w.globe.lift, c.n, d, readAt) : 0), range: own.range, rough: own.rough } : large(w.planet, d);
  o[i] = l.land; o[i + 1] = l.range; o[i + 2] = l.rough;
  const air = airOf(w);
  if (!air) { o[i + 3] = NaN; return; }
  const { seaLevelKelvin, annualRainMYr } = finerClimate({ ...air, seed: w.planet.seed, crust: c }, d, own?.swell);
  o[i + 3] = seaLevelKelvin; o[i + 4] = annualRainMYr;
}

// source: one face of CELLS by CELLS field samples, shared across levels by their exact cube coordinates.
const heldFields = new WeakMap<Living | Forming, BoundedMap<string, Float64Array>>();
export function fieldNode(w: Living | Forming, face: number, level: number, x: number, y: number) {
  let nodes = heldFields.get(w);
  if (!nodes) heldFields.set(w, nodes = new BoundedMap(CELLS * CELLS));
  const u = nodeAt(level, x), v = nodeAt(level, y);
  return nodes.getOrMake(`${face}/${u}/${v}`, () => {
    const values = new Float64Array(F);
    fields(w, direction(face, u, v), values, 0);
    return values;
  });
}

export function livingSheet(...args: Parameters<typeof livingSheetSteps>): IncisedSheet {
  return atOnce(livingSheetSteps(...args));
}

export function* livingSheetSteps(w: Living | Forming, face: number, level: number, x0: number, y0: number, nx: number, ny: number): Generator<void, IncisedSheet> {
  const { sheet, fill, record } = livingPlaces(w, face, level, x0, y0, nx, ny);
  for (let i = 0; i < nx * ny; i++) {
    if (i && i % nx === 0) yield;
    fill(i);
  }
  record();
  return sheet;
}

const tiles = new WeakMap<LivingSheet, { readonly face: number; readonly level: number }>();
export const tileOf = (sheet: LivingSheet) => tiles.get(sheet);

export function livingPlaces(w: Living | Forming, face: number, level: number, x0: number, y0: number, nx: number, ny: number, page = { x0, y0, nx, ny }): { sheet: IncisedSheet; fill(i: number): number; record(): void } {
  const n = nx * ny, R = w.radiusM, p = w.planet, s = p.seed, texel = texelM(R, level), at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y)), none = () => new Float32Array(n), up = Math.min(9.81 / p.gravity, 2);
  const hiddenM = none(), spreadM = none();
  const out: IncisedSheet = { x0, y0, nx, ny, h: new Float64Array(n), lost: none(), age: none(), fresh: none(), held: none(), wake: none(), rubble: none(), m: new Float64Array(n * 6), incisionM: none(), flowM3S: none(), water: none(), warm: none(), rain: none(), damp: none(), crest: none(), hiddenM, spreadM };
  tiles.set(out, { face, level });
  const m = new Float64Array(n * F);
  let smoothed: ((x: number, y: number, o: number) => void) | undefined;
  if (smoothFields(R, texel)) {
    const gx = Math.floor(x0 / COARSE) - 1, gy = Math.floor(y0 / COARSE) - 1, kx = Math.floor((x0 + nx - 1) / COARSE) + 3 - gx, ky = Math.floor((y0 + ny - 1) / COARSE) + 3 - gy, g = new Float64Array(kx * ky * F), made = new Uint8Array(kx * ky);
    smoothed = (x, y, o) => {
      const X = (x0 + x) / COARSE, Y = (y0 + y) / COARSE, a = Math.floor(X), b = Math.floor(Y), wx = cubic(X - a), wy = cubic(Y - b);
      for (let q = 0; q < 4; q++) for (let c = 0; c < 4; c++) {
        const z = wx[c]! * wy[q]!, u = a - gx + c - 1, v = b - gy + q - 1, node = v * kx + u;
        if (!made[node]) { made[node] = 1; g.set(fieldNode(w, face, level, (gx + u) * COARSE, (gy + v) * COARSE), node * F); }
        for (let k = 0; k < F; k++) m[o + k]! += z * g[node * F + k]!;
      }
    };
  }
  const plates = tape && new Float64Array(n), ranged = tape && new Float64Array(n), watered = tape && new Float64Array(n);
  const courses = 'rivers' in w.globe ? coursesAt({ globe: w.globe, radiusM: R }, texel) : undefined;
  const crust = w.globe.crust, basins = 'basins' in w.globe ? w.globe.basins : undefined, fires = crust ? ventsNear(crust, net(at, page.x0, page.y0, page.nx, page.ny), texel) : [], low = crust ? 40 : 90;
  // source: OURS, a shut hollow is dry land, so that its floor ends in a slope
  const dried = (d: Vector3, h: number) => h >= 1 ? h : mix(h, Math.max(1 + 0.02 * h, 0.6), shutShare(w.globe, d));
  const fill = (i: number) => {
    const x = i % nx, y = (i - x) / nx, o = i * F;
    if (smoothed) smoothed(x, y, o);
    else if ((x0 + x) % COARSE || (y0 + y) % COARSE) fields(w, at(x0 + x, y0 + y), m, o);
    else m.set(fieldNode(w, face, level, x0 + x, y0 + y), o);
    const d = at(x0 + x, y0 + y), q = scale(d, R), range = sat(m[o + 1]!), rough = sat(m[o + 2]!), base = crust ? m[o]! : broad({ land: m[o]!, range, rough }, w.globe.shore, p);
    lost.v = 0; hidden.meanM = 0; hidden.varianceM2 = 0;
    const land = smooth(-250, 500, base), high = up * mix(low, 2300 * positivePower(range, 1.3) + 260 * rough, land) * smooth(-3500, 200, base + 400) + low / 3;
    const folds = fbm(q, 34000, FOLD_AMPLITUDE * high, 0.79, texel, s + 600, 14);
    const spread = CREST * high;
    out.crest[i] = folds / spread;
    let h = base + folds + (crust ? 0 : 0.35 * high) + fbm(q, 21000, 0.09 * high + 26, 0.8, texel, s + 640, 90) + fbm(q, 60, 0.28 * (0.3 + rough), 0.85, texel, s + 670, 0.02);
    hiddenM[i] = hidden.meanM; spreadM[i] = Math.sqrt(hidden.varianceM2);
    if (plates) { plates[i] = base; ranged![i] = h; }
    for (const v of fires) h = volcano(crust!, v, d, R, h, texel);
    if (h < 1 && base > 0) h = mix(h, 8 - 0.02 * h, smooth(0, 45, base));
    if (!courses && !('settled' in w.globe)) {
      h = dried(d, h);
      out.h[i] = shoreHeightM(h);
      out.lost[i] = lost.v;
      out.warm[i] = m[o + 3]!;
      out.rain[i] = m[o + 4]!;
      return out.h[i]!;
    }
    const originalM = h;
    let water = 0, damp = 0, cut = false;
    const nearby = courses?.inCell(cellOf(d));
    if (nearby && (nearby.reaches.length || nearby.lakes.length)) {
      const { reaches, lakes, distances: at_ } = nearby;
      let bed = 0, bank = -Infinity;
      let cap = Infinity; const nR = reaches.length, nL = lakes.length;
      const b = bentPlaceM(q, texel, R, s);
      for (let k = 0; k < nR; k++) {
        const e = reaches[k]!, t = sat(dot(add(b, scale(e.a, -1)), e.ab) / e.l2);
        const widthM = riverHalfWidthM(e.qa + (e.qb - e.qa) * t);
        const farM = len(add(b, scale(unit(add(e.a, scale(e.ab, t))), -R)));
        const offM = farM - widthM;
        at_[NEAR_WORDS * k] = t;
        at_[NEAR_WORDS * k + 1] = offM;
        at_[NEAR_WORDS * k + 2] = widthM;
        const lowM = e.za + (e.zb - e.za) * t + 1.6, sideM = lowM + SLOPE * Math.max(offM, 0);
        const reached = offM <= VALLEY_M;
        at_[NEAR_WORDS * k + 3] = reached ? sideM : Infinity;
        at_[NEAR_WORDS * k + 4] = reached ? shown(valleyWidthM(widthM, h - lowM), texel) : 0;
        if (reached) cap = Math.min(cap, sideM);
      }
      for (let k = 0; k < nL; k++) {
        const e = lakes[k]!, far = len(add(b, scale(e.c, -1))), edge = lakeEdgeM(q, e.r, lakeSeed(s, e.index));
        const o = NEAR_WORDS * (nR + k);
        at_[o] = far;
        at_[o + 1] = edge;
        const sideM = far - edge <= e.marginM ? e.z + 1.6 + SLOPE * Math.max(far - edge, 0) : Infinity;
        at_[o + 3] = sideM;
        at_[o + 4] = 1;
        cap = Math.min(cap, sideM);
      }
      const pour = (code: number, z: number) => { if (z > cap || water > 0 && z > bed + 3 || code < 0.02 || water > 0 && Math.abs(z - bed) <= 3 && code <= water) return; water = code; bed = z; };
      for (let k = 0; k < nR; k++) {
        const e = reaches[k]!, t = at_[NEAR_WORDS * k]!, off = at_[NEAR_WORDS * k + 1]!, W = at_[NEAR_WORDS * k + 2]!, flow = e.qa + (e.qb - e.qa) * t, z = e.za + (e.zb - e.za) * t, far = off + W;
        if (off > VALLEY_M) continue;
        const plain = plainM(W), side = Math.max(off - plain, 0) / RISE_OVER_M;
        const riseM = RISE_M * positivePower(side, RISE_POWER);
        const floor = z + 1.6 + 0.0022 * Math.max(off, 0) + (crust ? bankRiseM(s, riseM, texel) : riseM);
        h = mix(h, Math.min(h, floor + 0.12 * Math.max(Math.min(h - floor, 200), 0)), shown(valleyWidthM(W, originalM - z - 1.6), texel));
        if (W < 0.03 * texel) continue;
        if (off <= 0) out.flowM3S[i] = Math.max(out.flowM3S[i]!, flow);
        bank = Math.max(bank, z + 1.2 - 0.004 * Math.max(off, 0) - 0.3 * Math.max(off - 350 - 2 * W, 0));
        damp = Math.max(damp, sat(1 - Math.max(off, 0) / (300 + 6 * W)));
        const share = sat((W - far) / texel + 0.5) * Math.min(1, 2 * W / texel);
        if (share > 0) { const fw = far / W, deep = riverDepthM(flow) * Math.max(1 - fw * fw, 0), code = share < 0.999 ? 0.5 * share : 0.5 + 0.5 * Math.sqrt(sat(deep / DEEP_M)); pour(code, z); }
      }
      cut = h < originalM;
      for (let k = 0; k < nL; k++) {
        const e = lakes[k]!, far = at_[NEAR_WORDS * (nR + k)]!, edge = at_[NEAR_WORDS * (nR + k) + 1]!, off = far - edge;
        if (off > e.marginM) continue;
        const out_ = Math.max(off, 0); h = Math.min(h, e.z + 2 + 0.05 * out_ + 6e-5 * out_ * out_); const down = Math.max(out_ - 0.15 * e.r - 200, 0);
        bank = Math.max(bank, e.z + 1.5 - 0.004 * out_ - damFallM(down)); if (off > 0) damp = Math.max(damp, sat(1 - off / 900));
        const share = sat(0.5 - off / texel) * Math.min(1, 2 * edge / texel);
        if (share > 0) { const fe = Math.min(far / edge, 1), deep = e.deep * (1 - fe * fe * Math.sqrt(fe)), code = share < 0.999 ? 0.5 * share : 0.5 + 0.5 * Math.sqrt(sat(deep / DEEP_M)); pour(code, e.z); }
      }
      h = Math.max(h, bank);
      if (h > cap) {
        const high = h;
        let byRiver = false;
        for (let k = 0; k < nR + nL; k++) {
          const sideM = at_[NEAR_WORDS * k + 3]!, worn = high > sideM ? mix(high, sideM, at_[NEAR_WORDS * k + 4]!) : high;
          if (worn < h) { h = worn; byRiver = k < nR; }
        }
        if (byRiver) cut = true;
      }
      if (water > 0) { if (bed <= 0.5 && h < 0.5) water = 0; else h = mix(h, bed, Math.min(1, 2 * water)); }
    }
    const shut = basins ? basinAt(basins.at, GLOBE_SIDE, d) : 0, stands = shut ? basins!.level[shut]! : -1;
    if (water === 0) h = shoreHeightM(stands > 0 ? h : dried(d, h));
    const bedM = h;
    if (stands > 0 && h < stands) { water = 0.5 + 0.5 * Math.sqrt(sat((stands - h) / DEEP_M)); h = stands; }
    else if (shut && water === 0) { damp = Math.max(damp, stands > 0 ? sat(1 - (h - stands) / 12) : 0); }
    if (watered) watered[i] = h;
    if (cut) {
      out.incisionM[i] = Math.max(0, shoreHeightM(originalM) - h);
      out.crest[i] = (folds - out.incisionM[i]!) / spread;
    }
    out.h[i] = h; out.lost[i] = lost.v; out.water[i] = water; out.warm[i] = m[o + 3]!; out.rain[i] = Math.max(m[o + 4]!, 0); out.damp[i] = damp; out.rubble[i] = 0.4 * range; out.age[i] = 1;
    return bedM;
  };
  const record = () => {
    if (tape) {
      const rough = (values: Float64Array) => ({ kind: 'height' as const, width: nx, height: ny, values });
      tape.step('plates', { seed: p.seed, shore: w.globe.shore }, { height: plates }, rough(plates!));
      tape.step('wear: ranges, hills and coast', { texelM: texel }, { height: ranged }, rough(ranged!));
      tape.step('water: rivers and lakes', courses?.counts(), { height: watered, water: out.water }, rough(watered!));
      tape.step('flat shore', undefined, { height: out.h }, rough(out.h.slice()));
    }
  };
  return { sheet: out, fill, record };
}

function shoreHeightM(h: number) {
  if (Math.abs(h) >= 40) return h;
  return h < 0 ? h * (0.35 + 0.65 * smooth(0, 40, -h)) : h * (0.3 + 0.7 * smooth(0, 40, h));
}

export function* net(at: (x: number, y: number) => Vector3, x0: number, y0: number, nx: number, ny: number): Iterable<Vector3> { const k = Math.max(2, Math.ceil(len(add(at(x0, y0), scale(at(x0 + nx, y0 + ny), -1))) * BIN_SIDE)); for (let b = 0; b <= k; b++) for (let a = 0; a <= k; a++) yield at(x0 + a * (nx - 1) / k, y0 + b * (ny - 1) / k); }
