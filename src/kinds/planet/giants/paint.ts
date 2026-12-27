/** Cloud, dye and height of the tops of a giant from its traced weather: giants.py `_paint`, with the edits of saturnmap.py, and globe.py `bake`, of cloud/ringed-giants, line by line. */
import { interp } from '../../../core/math/table';
import { drift, run, unit, type Flow, type V3 } from './flow';
import type { Kind } from './kinds';
import { fbm, FOUND, Weather } from './trace';

const smooth = (x: number, a: number, b: number) => { x = Math.min(Math.max((x - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); }, clip = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), sq = (x: number) => x * x, DEG = 180 / Math.PI;
/** Cloud, dye, height km, clearing. */
export type Paint = [cloud: number, dye: number, km: number, open: number];
/** `r`: after each call, how far the place is from every listed spot, in that spot's own radius. */
export function painter(W: Weather): ((P: V3, found: ArrayLike<number>, at: number, n: Float64Array) => Paint) & { r: Float64Array } {
  const K = W.K, spots = W.spots(), V = W.F.vortices, r = new Float64Array(V.length), g = new Float64Array(V.length), lats = K.bands.map(b => b[0]), rough = K.bands.map(b => b[3]);
  return Object.assign((P: V3, o: ArrayLike<number>, at: number, n: Float64Array): Paint => {
    const la = Math.asin(clip(P[2], -1, 1)) * DEG, [n1, n2, n3] = n as unknown as [number, number, number], cloud = o[at]!, dye = o[at + 1]!, fresh = o[at + 2]!, turned = o[at + 3]!, clear = o[at + 4]!; spots(P, r, g);
    let c: number, d: number, h: number;
    // beyond.py `globe`: the cloud before its day clears it, and the largest noise, each between the ends of what it takes.
    if (K.far) return [clip((cloud + K.far.streak * (.6 * n1 + .36 * n2 + .12 * n3) + 1.2 * turned + 2 * fresh + 1.5) / 4, 0, 1), clip((n1 + 4) / 8, 0, 1), 0, 0];
    if (K.name === 'jupiter') {
      const po = smooth(Math.abs(la), 42, 60), a = .35 + .65 * interp(la, lats, rough), turn = turned * (Math.abs(la) > 78 ? .6 : 1);
      c = cloud + (a + .5 * po) * (.13 * n1 + .11 * n2 + .03 * n3) + (.8 + .9 * po) * turn + 2 * fresh - .35 * clear; d = Math.max(dye * (1 + a * (.24 * n1 - .2 * n2)) - .6 * turn - 2.2 * fresh - .3 * clear, .02) * 2.35;
      V.forEach((v, k) => {
        if (Math.abs(v[1]) > 80) {
          // Polar cyclones: a clear eye, and arms of cloud wound the way the wind turns.
          const x = r[k]!, arm = Math.sin(3 * g[k]! + Math.sign(v[1]) * 5.5 * Math.log(Math.max(x, .05)) + .7 * n1), q = Math.exp(-sq(sq(x / 1.45))); c += q * (.30 * arm * smooth(x, .1, .4) + .16) - .5 * Math.exp(-sq(x / .16)); d *= 1 - .45 * q; return;
        }
        const x = r[k]! * (1 + .02 * clip(n1, -2, 2)), core = Math.exp(-((x / 1.02) ** 6));
        if (v[2] > 4e6) {
          const ring = Math.exp(-sq((x - 1.32) / .2)); c = c * (1 - .7 * ring) + .9 * .7 * ring; d *= 1 - .8 * ring; c = c * (1 - core) + core * (.92 + .06 * n2);
          d = d * (1 - core) + core * Math.max(4.9 + .8 * Math.sin(2 * g[k]! + 5 * Math.log(Math.max(x, .08)) + .8 * n1) * smooth(x, .1, .4) + .7 * n1 + .55 * n2 + .3 * n3 - .9 * Math.exp(-sq((x - .55) / .22)) + .5 * Math.exp(-sq(x / .25)), .8);
        } else if (v[2] > 2.4e6) { c = c * (1 - core) + core * .9; d = d * (1 - core) + core * (.35 + 1.1 * Math.exp(-sq((x - .55) / .22)) + .1 * n2); }
        else if (v[4] > 0) { c = c * (1 - .9 * core) + .9 * core * (.95 + .04 * n2); d *= 1 - .85 * core; }
        else { c = c * (1 - core) + core * (.08 + .03 * n2); d = d * (1 - core) + core * (3 + .3 * n2); }
      });
      h = K.relief * c + 14 * clip(fresh * 6, 0, 1);
    } else if (K.name === 'saturn') {
      c = cloud + .035 * n1 + .03 * n2 + .02 * n3 + .9 * turned + 1.4 * fresh; d = Math.max(dye * (1 + .05 * n1 + .04 * n2) - .4 * turned - .6 * fresh, .02) * 3.2;
      V.forEach((v, k) => { const core = Math.exp(-(r[k]! ** 4)); if (Math.abs(v[1]) > 80) { c -= .25 * core; d += 1.2 * core; } else { c += .22 * core; d -= .6 * core; } });
      h = K.relief * c;
    } else {
      const nep = K.name === 'neptune', streak = smooth(.62 * n1 + .62 * n2 + .22 * n3 + 9 * turned, nep ? .45 : 1.9, nep ? 3.1 : 3.6);
      c = (nep ? .05 : 1.5) * cloud * (1 + (nep ? .3 : .06) * n1) + streak * cloud * (nep ? 8 : 1.6) + (nep ? 3 : .7) * fresh * smooth(n2, -.6, 1.4); d = dye + (.05 * n1 + .03 * n2) * (nep ? 1 : .5) - .8 * turned;
      V.forEach((v, k) => {
        if (v[2] > 2.5e6) { const core = Math.exp(-((r[k]! / .95) ** 6)); d = d * (1 - core) + core * (.98 + .05 * n2); c *= 1 - core; c += Math.exp(-sq((r[k]! - 1.18) / .16)) * smooth(-(la - v[1]) / DEG * W.F.R / v[2], .15, .9) * smooth(n2 + .4 * n3, -.5, 1.3) * .8; }
        else { c += .7 * Math.exp(-((r[k]! / .55) ** 4)) * smooth(n2, -1.2, .8); d += .25 * Math.exp(-(r[k]! ** 4)); }
      });
      h = K.relief * c; d = clip(d, 0, 1) * 5.5;
    }
    const open = K.name === 'jupiter' ? .55 * smooth(Math.abs(la), 62, 80) * smooth(.75 - c, .1, .7) + .58 * smooth(clear * (1 + .3 * n1 + .3 * n2), .03, .42) * (1 - smooth(fresh, .02, .1)) : 0;
    return [c, d, h, open];
  }, { r });
}
/** Mean over an even stretch of `cos(pi / 6 * .96) / cos(x * .96)`, the side of the hexagon. */
const HEXAGON = (() => { let s = 0; for (let i = 0; i < 99; i++) s += Math.cos(Math.PI / 6 * .96) / Math.cos((-.5 + i / 98) * Math.PI / 3 * .96); return s / 99; })();
/** Edits made for the globes with rings: stronger, narrower belts, a golden equator and a hexagon on Saturn; fainter belts and sharper streaks on Neptune; the bright cap of Uranus. */
export function touch(kind: Kind['name'], P: V3, [c, d, h, open]: Paint, n: Float64Array): Paint {
  const la = Math.asin(clip(P[2], -1, 1)) * DEG, [n1, n2, n3] = n as unknown as [number, number, number];
  if (kind === 'saturn') {
    const q = la + .5 * clip(n1, -2, 2) * .35, b = (.10 * Math.sin(q * .62) + .07 * Math.sin(q * 1.31 + 1) + .05 * Math.sin(q * 2.7 + 2.2) + .025 * Math.sin(q * 6.1)) * smooth(Math.abs(la), 3, 12), lo = Math.atan2(P[1], P[0]), third = Math.PI / 3;
    c += .55 * b; d = d * (1 + 1.2 * b) + .55 * Math.exp(-sq(la / 9));
    if (la > 60) {
      const x = lo - third * Math.floor(lo / third) - Math.PI / 6, side = Math.cos(Math.PI / 6 * .96) / Math.cos(x * .96), rho = (90 - la) / (12.9 * (1 + (side / HEXAGON - 1))), inn = 1 - smooth(rho, .93, 1.03), jet = Math.exp(-sq((rho - 1) / .035)), out = Math.exp(-sq((rho - 1.09) / .045)), rings = Math.sin(rho * 34 + .3 * n2) * smooth(rho, .12, .3) * inn, eye = Math.exp(-((rho / .115) ** 4)), wall = Math.exp(-sq((rho - .15) / .03));
      d += inn * (.42 + .30 * rings) - .45 * jet + .25 * out + 1.6 * eye - .5 * wall; c += -.06 * inn + .10 * jet - .28 * eye + .15 * wall + .05 * rings;
    }
    const south = Math.exp(-(((90 + la) / 1.9) ** 4)); return [c - .28 * south, Math.max(d + 1.6 * south, .02), h, open];
  }
  if (kind === 'neptune') {
    const q = la + 1.2 * clip(n1, -2, 2), b = .5 * Math.sin(q * .21 + .6) + .35 * Math.sin(q * .43 + 2) + .2 * Math.sin(q * .9), band = Math.exp(-sq((la + 43) / 5)) + .8 * Math.exp(-sq((la - 30) / 5)) + .7 * Math.exp(-sq((la + 28) / 3)) + .45 * Math.exp(-sq((la + 70) / 2.2));
    return [.5 * smooth(c, .02, .9) + .85 * smooth(.75 * n1 + .5 * n2 + .35 * n3, .55, 3.1) * band, clip(d + 1.2 * b + .16 * n1 + .12 * n2, 0, 5.5), 0, open];
  }
  if (kind === 'uranus') {
    const cap = smooth(la + .6 * clip(n1, -2, 2), 41, 52), b = .16 * Math.sin(la * .32) + .10 * Math.sin(la * .74 + 1) + .05 * Math.sin(la * 1.7), s = smooth(.7 * n1 + .5 * n2 + .3 * n3, 1.7, 2.7) * (Math.exp(-sq((la - 33) / 4)) + .6 * Math.exp(-sq((la + 30) / 4)));
    return [c + .075 * cap + .03 * Math.exp(-sq((la - 47) / 4)) + .5 * s, clip(d + .9 * b - 1.1 * cap, 0, 5.5), h, open];
  }
  return [c, d, h, open];
}
/** Cloud and dye as places between the columns that were solved. */
export function axes(K: Kind, c: number, d: number): [number, number] {
  const D = K.depths, n = D.map((_, i) => i); c = clip(c, 0, 1);
  return [D[0]! > 0 ? interp(c * Math.log(30), D.map(x => Math.log(x / D[0]!)), n) : interp(c * D[D.length - 1]!, D, n), interp(d, K.dyes, K.dyes.map((_, i) => i))];
}
/** A map by longitude from 0 and latitude from the south pole, `rows` by twice that, FIELDS a place: cloud and dye on the axes of the columns, height km, clearing, haze in the clearing. */
export interface GiantMap { rows: number; data: Float32Array }
export const FIELDS = 5;
/** Parcels are traced on a grid half as fine; where they came from is smooth, so that is read between, and the noise is made at full detail there. Where winds are too fast for that each place is traced. Yields what is done, 0 to 1. */
export function* giantMap(F: Flow, K: Kind, rows: number, touched = true, kept?: Weather['run']): Generator<number, GiantMap> {
  let r = kept; if (!r) { const g = run(F); for (;;) { const s = g.next(); if (s.done) { r = s.value; break; } yield .6 * s.value; } }
  const dl = Math.PI / rows, px = F.R / 1e3 * dl, W = new Weather(F, K, r, px), each = K.far ? 1 : 2, hy = rows / each, hx = 2 * hy, S = W.stops.length, L = FOUND + 3 * S, half = new Float32Array(hy * hx * L), P = new Float64Array(3 * hx);
  for (let j = 0; j < hy; j++) {
    const la = -Math.PI / 2 + (j + .5) * each * dl; for (let i = 0; i < hx; i++) { const lo = (i + .5) * each * dl; P[3 * i] = Math.cos(la) * Math.cos(lo); P[3 * i + 1] = Math.cos(la) * Math.sin(lo); P[3 * i + 2] = Math.sin(la); }
    const { found, from } = W.trace(P); for (let i = 0; i < hx; i++) { half.set(found.subarray(i * FOUND, (i + 1) * FOUND), (j * hx + i) * L); half.set(from.subarray(3 * i * S, 3 * (i + 1) * S), (j * hx + i) * L + FOUND); }
    yield .6 + .3 * j / hy;
  }
  const out = new Float32Array(rows * 2 * rows * FIELDS), v = new Float64Array(L), n = new Float64Array(3), paint = painter(W);
  const cell = (y: number, x: number) => { const over = y < 0 || y >= hy; return ((over ? y < 0 ? 0 : hy - 1 : y) * hx + (x + (over ? hx / 2 : 0) + hx) % hx) * L; };
  for (let j = 0; j < rows; j++) {
    const la = -Math.PI / 2 + (j + .5) * dl, f0 = each === 1 ? j : (la + Math.PI / 2) / (2 * dl) - .5, J = Math.floor(f0), f = f0 - J;
    for (let i = 0; i < 2 * rows; i++) {
      const lo = (i + .5) * dl, g0 = each === 1 ? i : lo / (2 * dl) - .5, I = Math.floor(g0), g = g0 - I, a = cell(J, I), b = cell(J, I + 1), c = cell(J + 1, I), d = cell(J + 1, I + 1), at: V3 = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
      for (let k = 0; k < L; k++) v[k] = (1 - f) * ((1 - g) * half[a + k]! + g * half[b + k]!) + f * ((1 - g) * half[c + k]! + g * half[d + k]!);
      for (let s = 0; s < S; s++) { const o = FOUND + 3 * s, l = Math.hypot(v[o]!, v[o + 1]!, v[o + 2]!); v[o]! /= l; v[o + 1]! /= l; v[o + 2]! /= l; }
      W.noises(v, FOUND, px, n); let p = paint(at, v, 0, n); if (touched) p = touch(K.name, at, p, n);
      const [x, y] = K.far ? p : axes(K, p[0], p[1]); out.set([x, y, p[2], p[3], clip(.8 + .2 * n[1]!, 0, 1)], (j * 2 * rows + i) * FIELDS);
    }
    yield .9 + .1 * j / rows;
  }
  return { rows, data: out };
}

/** A piece of the weather for close views (near.py `patch`): flat about a place, by distance and bearing, `km` a texel. `spot`: about the first listed spot, wherever it is now. */
export interface Piece { kind: Kind['name']; lon: number; lat: number; spot?: boolean; wide: number; tall: number; km: number; touched: boolean }
export const PIECES: Record<string, Piece> = {
  spot: { kind: 'jupiter', lon: 0, lat: 0, spot: true, wide: 46000, tall: 32000, km: 13, touched: false }, festoon: { kind: 'jupiter', lon: -60, lat: 7, wide: 52000, tall: 34000, km: 15, touched: false },
  southpole: { kind: 'jupiter', lon: 15, lat: -89.99, wide: 64000, tall: 64000, km: 28, touched: false }, northpole: { kind: 'jupiter', lon: 15, lat: 89.99, wide: 64000, tall: 64000, km: 28, touched: false }, hexagon: { kind: 'saturn', lon: 15, lat: 89.99, wide: 76000, tall: 76000, km: 32, touched: false } };
/** `nx` by `ny` from the north west, FIELDS a texel as GiantMap has them; `centre`, `east`, `north`: unit vectors on the planet's axes. */
export interface PieceMap { nx: number; ny: number; km: number; radiusKm: number; centre: V3; east: V3; north: V3; data: Float32Array }
/** Traced at every `each`th texel and read between; the noise is made at each. */
export function* pieceMap(F: Flow, K: Kind, p: Piece, each: 1 | 2 = 2, kept?: Weather['run']): Generator<number, PieceMap> {
  let r = kept; if (!r) { const g = run(F); for (;;) { const s = g.next(); if (s.done) { r = s.value; break; } yield .3 * s.value; } }
  const W = new Weather(F, K, r, p.km), R = F.R / 1e3, nx = Math.trunc(p.wide / p.km), ny = Math.trunc(p.tall / p.km), S = W.stops.length, L = FOUND + 3 * S, lon = p.spot ? F.vortices[0]![0] + drift(F, 0, W.t1) : p.lon, lat = p.spot ? F.vortices[0]![1] : p.lat;
  const centre = unit(lon, lat), a = lon * Math.PI / 180, east: V3 = [-Math.sin(a), Math.cos(a), 0], north: V3 = [centre[1] * east[2] - centre[2] * east[1], centre[2] * east[0] - centre[0] * east[2], centre[0] * east[1] - centre[1] * east[0]];
  const place = (i: number, j: number): V3 => { const X = (i + .5) * p.km - p.wide / 2, Y = p.tall / 2 - (j + .5) * p.km, l = Math.hypot(X, Y) + 1e-9, c = Math.cos(l / R), s = Math.sin(l / R) / l; return [0, 1, 2].map(k => c * centre[k]! + s * (X * east[k]! + Y * north[k]!)) as V3; };
  const hx = Math.ceil(nx / each) + 1, hy = Math.ceil(ny / each) + 1, half = new Float32Array(hx * hy * L), row = new Float64Array(3 * hx);
  for (let j = 0; j < hy; j++) { for (let i = 0; i < hx; i++) row.set(place(i * each, j * each), 3 * i); const { found, from } = W.trace(row); for (let i = 0; i < hx; i++) { half.set(found.subarray(i * FOUND, (i + 1) * FOUND), (j * hx + i) * L); half.set(from.subarray(3 * i * S, 3 * (i + 1) * S), (j * hx + i) * L + FOUND); } yield .3 + .6 * j / hy; }
  const data = new Float32Array(nx * ny * FIELDS), v = new Float64Array(L), n = new Float64Array(3), paint = painter(W);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const I = Math.floor(i / each), J = Math.floor(j / each), g = i / each - I, f = j / each - J, o = (J * hx + I) * L, at = place(i, j);
      for (let k = 0; k < L; k++) v[k] = (1 - f) * ((1 - g) * half[o + k]! + g * half[o + L + k]!) + f * ((1 - g) * half[o + hx * L + k]! + g * half[o + hx * L + L + k]!);
      for (let s = 0; s < S; s++) { const q = FOUND + 3 * s, l = Math.hypot(v[q]!, v[q + 1]!, v[q + 2]!); v[q]! /= l; v[q + 1]! /= l; v[q + 2]! /= l; }
      W.noises(v, FOUND, p.km, n); let q = paint(at, v, 0, n); if (p.touched) q = touch(K.name, at, q, n);
      let [c, d, h] = q;
      if (K.name === 'jupiter' && p.km < 40) {
        // Small heads above the bright deck, tens of km across.
        const fr = F.R / 1.5e5, u = Math.fround(fbm(Math.fround(at[0]) * fr, Math.fround(at[1]) * fr, Math.fround(at[2]) * fr * 1.5, 77, 4, .55)), near = Math.min(...paint.r), pop = smooth(u + .8 * n[1]! + .7 * n[0]!, 2, 3.6) * smooth(c, .55, .85) * (1 - .7 * smooth(-near, -1.05, -.9));
        h += 12 * pop; c += .15 * pop; d *= 1 - .6 * pop; h += 1.6 * n[2]! + 1.2 * u * smooth(c, .2, .6);
      }
      const [x, y] = axes(K, c, d); data.set([x, y, h, q[3], clip(.8 + .2 * n[1]!, 0, 1)], (j * nx + i) * FIELDS);
    }
    if (j % 16 === 0) yield .9 + .1 * j / ny;
  }
  return { nx, ny, km: p.km, radiusKm: R, centre, east, north, data };
}
