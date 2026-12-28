import { radiationUmK as HC_UM_K, planckHz, occupation } from '../../core/physics/light/planck';
import { lightSpeedUmS, solarLuminosityW } from '../../core/physics/constants';
import * as det from '../../core/math/det';
import { keyOf, addressRow } from '../rows';
import { addLight } from '../census/starlight';
import { ENTRY_BYTES, type FarEntries, type Place, type Vec3 } from '../interface';
import { hydrogen, lightAt, readFlux } from '../time/light';
import { firstLightKelvin as T0 } from '../../core/physics/cosmology/numbers';
import { defaultCosmology } from '../../core/physics/cosmology';

// source: default_sed_v2.json (nMgy of 1e6 r-Suns at 1 Mpc)
const NMGY = 1380.384265e-6;
export const HEADER_BYTES = 64;
export function headerTable() {
  const header = new Float32Array(HEADER_BYTES / 4);
  header[15] = HEADER_BYTES / 16;
  return header;
}
export const SKY_ROOM = 16 * 1024 * 1024;
const ARCSEC = 648000 / Math.PI, SKY_TILE_PX = 16, MPC_PC = 1e6;

const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
// source: cloud/names-and-search (search/walk.ts)
export function axesOf(z: Vec3, turnRad: number): [Vec3, Vec3, Vec3] {
  let x = cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z); const l = det.hypot(...x); x = x.map(v => v / l) as Vec3;
  const y = cross(z, x), { c: C, s: S } = det.turn(turnRad / (2 * Math.PI));
  return [x.map((v, i) => C * v + S * y[i]!) as Vec3, y.map((v, i) => C * v - S * x[i]!) as Vec3, z];
}

export interface Seen {
    key: string; eta?: number; row: number; name: [hi: number, lo: number];
  /** Mpc from `Listing.from`. */ at: Vec3; axis: Vec3; turn: number; z: number; kind: number; satellite: boolean;
    light: Float32Array;
  ball: Float32Array;
  ballKpc: number; discKpc: number;   flat: number; round: number;
  dustPower: number; dustK: number; radio: number; xray: number;
  fade: number;
}
const octahedral = (u: number, v: number): Vec3 => {
  let x = u, y = v; const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0) { x = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); }
  const l = det.hypot(x, y, z); return [x / l, y / l, z / l];
};
const PATCHY = new Set([4, 5, 7]);

export { keyOf } from '../rows';
/** Mpc from a to b: cells first, so nothing large is rounded. */
export const between = (a: Place, b: Place): Vec3 => [0, 1, 2].map(i => b.cell[i]! - a.cell[i]! + (b.offset[i]! - a.offset[i]!) / MPC_PC) as Vec3;

export function readEntries(e: FarEntries, from: Place, most = Infinity, start = 0): Seen[] {
  const v = new DataView(e.gpu), out: Seen[] = [], from0 = from.offset.map(x => x / MPC_PC);
  for (let i = start; i < Math.min(e.count, most); i++) {
    const o = i * ENTRY_BYTES, flags = v.getUint16(o + 18, true), L = (w: number) => readFlux(v, o, w);
    const at = [0, 1, 2].map(a => v.getInt32(o + 4 * a, true) - from.cell[a]! + (e.offset[3 * i + a]! - from0[a]!)) as Vec3;
    const light = e.light.slice(8 * i, 8 * i + 8);
    const old = L(32), disc = L(34), mid = L(36), young = L(38), all = Math.max(1e-9, old + disc + mid + young);
    const recent = (mid + young) / all, ball = new Float32Array(8);
    for (let b = 0; b < 8; b++) { const y = recent * YOUNG[b]!; ball[b] = Math.min(1, old / Math.max(1e-9, old + disc) * (1 - recent) / (1 - recent + y)); }
    out.push({
      key: keyOf(addressRow(e, i)), eta: e.eta[i],
      row: i, name: [e.name[2 * i]!, e.name[2 * i + 1]!], at, light, ball,
      axis: octahedral(v.getInt16(o + 24, true) / 32767, v.getInt16(o + 26, true) / 32767), turn: v.getUint16(o + 28, true) / 65536,
      z: det.pow(2, v.getUint16(o + 30, true) / 5000) - 1, kind: flags >> 4 & 15, satellite: !!(flags & 1), fade: (flags >> 8) / 255,
      ballKpc: L(44) / 1000, discKpc: L(46) / 1000, flat: Math.min(1, 1.2 * v.getUint8(o + 48) / 255), round: v.getUint8(o + 49) / 255,
      dustPower: L(56), dustK: Math.max(5, v.getUint8(o + 54)), radio: L(58), xray: L(60) * 1e30,
    });
  }
  return out;
}
const YOUNG = (() => {
  const young = new Float64Array(8), old = new Float64Array(8);
  addLight(1, 0, 1e9, 0, young); addLight(1, 1e9, 1.2e10, 0, old);
  return Array.from(young, (y, b) => y / young[4]! / (old[b]! / old[4]!));
})();
export function plainLight(suns: number, recent: number): Float32Array {
  const old = new Float64Array(8); addLight(1, 1e9, 1.2e10, 0, old);
  return Float32Array.from(old, (o, b) => suns * o / old[4]! * (1 - recent + recent * YOUNG[b]!));
}
export const ballShare = (ball: number, recent: number) => Float32Array.from(YOUNG, y => Math.min(1, ball / (1 - recent + recent * y)));

const body = (um: number, T: number) => { const x = HC_UM_K / (um * T); return x > 600 ? 0 : 15 / det.whole(Math.PI, 4) * det.whole(x, 4) * occupation(x); };
const SUN_R_LSUN = 0.71, R_UM = 0.6166, R_HZ = lightSpeedUmS / R_UM, LSUN_W = solarLuminosityW;
// source: docs/universe-catalogue.md section 4
export function spectrumAt(s: Pick<Seen, 'light' | 'dustPower' | 'dustK' | 'radio' | 'xray'>, um: number): number {
  let sum = um > 0.0912 && um < 60 ? lightAt(s.light, 0, um) : 0;
  if (um > 3) sum += s.dustPower * grey(um, s.dustK) / SUN_R_LSUN * (um / R_UM);
  const unitWPerHz = SUN_R_LSUN * LSUN_W / R_HZ;
  if (um > 100) sum += s.radio / unitWPerHz * det.pow(um / 214137, 0.75);
  const keV = 1.23984198e-3 / um;
  if (keV > 0.1 && keV < 100) sum += s.xray * 1e-7 / unitWPerHz * det.pow(keV, -0.8) * XRAY_PER_HZ;
  return sum;
}
const XRAY_PER_HZ = 0.2 / (det.pow10(0.2) - det.pow(2, 0.2)) / 2.41799e17;
const greys = new Map<number, number>();
function grey(um: number, T: number) {
  let n = greys.get(T);
  if (n === undefined) { n = 0; for (let i = 0; i < 200; i++) { const l = 3 * det.pow10(3.5 * i / 199); n += body(l, T) * det.pow(l / 100, -1.6) * Math.LN10 * 3.5 / 199; } greys.set(T, n); }
  return body(um, T) * det.pow(um / 100, -1.6) / n;
}
/** nMgy of one Sun's r light per frequency at a comoving distance, for a source at redshift z seen by an eye of today: 1 / d_L^2 times the band's own stretch. */
export const dimming = (mpc: number, z: number) => NMGY / (mpc * mpc * (1 + z));
/** nMgy a square arcsecond of the light of the early universe, for an eye at redshift zEye. First form: one temperature, no ripples. */
export function firstLight(um: number, zEye = 0): number {
  const T = T0 * (1 + zEye), x = HC_UM_K / (um * T);
  if (!(um > 0) || x > 600) return 0;
  const nu = lightSpeedUmS / um, B = planckHz(nu, T);
  return B / (ARCSEC * ARCSEC) / 3.6307805e-32;
}

export interface View {
  width: number; height: number; focal: number;
    rotation: ArrayLike<number>;
  /** Mpc from `Listing.from`, in universe axes. */ eye: Vec3;
    axes: readonly [Vec3, Vec3, Vec3];
}
export interface Spot { seen: Seen; x: number; y: number;   size: number; /** Mpc. */ distance: number;   flux: number }

const nearer = (s: Seen) => 1 + s.z;
export const halfLight = (s: Seen) => Math.max(s.discKpc * (1 - s.ball[4]!) + s.ballKpc * s.ball[4]!, 1e-3);
export function project(v: View, at: Vec3): { x: number; y: number; depth: number; d: Vec3; distance: number } | null {
  const u = [at[0] - v.eye[0], at[1] - v.eye[1], at[2] - v.eye[2]], r = v.rotation;
  const d = v.axes.map(a => a[0] * u[0]! + a[1] * u[1]! + a[2] * u[2]!) as Vec3;
  const depth = -(d[0] * r[6]! + d[1] * r[7]! + d[2] * r[8]!), distance = det.hypot(...d);
  if (!(depth > 1e-3 * distance)) return null;
  return { x: v.width / 2 + v.focal * (d[0] * r[0]! + d[1] * r[1]! + d[2] * r[2]!) / depth, y: v.height / 2 + v.focal * (d[0] * r[3]! + d[1] * r[4]! + d[2] * r[5]!) / depth, depth, d, distance };
}
type Projected = NonNullable<ReturnType<typeof project>>;
const sizeAt = (v: View, s: Seen, distance: number) => halfLight(s) * nearer(s) / 1000 / distance * v.focal;
/** Half-light radius in pixels by distance alone, wherever the eye looks. */
export const sizeAround = (v: View, s: Seen, at: Vec3 = s.at) => sizeAt(v, s, det.hypot(at[0] - v.eye[0], at[1] - v.eye[1], at[2] - v.eye[2]));
function beside(v: View, p: Projected, size: number) {
  const reach = 6 * size;
  return p.x < -reach || p.y < -reach || p.x > v.width + reach || p.y > v.height + reach;
}

export function sceneSizes(v: View, list: readonly Seen[], key: string, leastPx: number) {
  let ownPx = 0, bestPx = leastPx, best = '';
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    if (s.key !== key) {
      const x = s.at[0] - v.eye[0], y = s.at[1] - v.eye[1], z = s.at[2] - v.eye[2];
      const reachMpc = halfLight(s) * nearer(s) / 1000 * v.focal / bestPx;
      if (x * x + y * y + z * z > reachMpc * reachMpc) continue;
    }
    if (s.key === key) { ownPx = sizeAround(v, s); continue; }
    const p = project(v, s.at);
    if (!p) continue;
    const size = sizeAt(v, s, p.distance);
    if (beside(v, p, size)) continue;
    if (size > bestPx) { bestPx = size; best = s.key; }
  }
  return { ownPx, bestPx, best };
}

export function spots(v: View, list: readonly Seen[], um = 0.55, drawn?: ReadonlySet<string>): Spot[] {
  const out: Spot[] = [];
  for (const s of list) {
    const p = project(v, s.at);
    if (!p) continue;
    const size = sizeAt(v, s, p.distance);
    if (beside(v, p, size) && !drawn?.has(s.key)) continue;
    out.push({ seen: s, x: p.x, y: p.y, size, distance: p.distance, flux: spectrumAt(s, um / (1 + s.z)) * dimming(p.distance, s.z) });
  }
  return out;
}

export function skyTable(v: View, list: readonly Seen[], waves: readonly number[], base: number, hidden: ReadonlySet<string>, most = Infinity, weight?: ArrayLike<number>, roomBytes = SKY_ROOM) {
  const nx = Math.ceil(v.width / SKY_TILE_PX), ny = Math.ceil(v.height / SKY_TILE_PX), first = 1 + nx * ny, pitch = ARCSEC / v.focal;
  const emitted = new Map<string, number>();
  let limited = false;
  const budget = Math.min(roomBytes, SKY_ROOM);
  const whole = new Uint32Array(nx * ny), sharp = new Uint32Array(nx * ny), key = waves.join();
  let galaxies = 0, listed = 0, sharps = 0, rows = 0;
  const box = (x: number, y: number, r: number, o: number) => {
    if (x + r < 0 || y + r < 0 || x - r >= v.width || y - r >= v.height || !(r > 0)) { boxes[o] = boxes[o + 2] = 1; boxes[o + 1] = boxes[o + 3] = 0; return 0; }
    const x0 = boxes[o] = Math.max(0, Math.floor((x - r) / SKY_TILE_PX)), x1 = boxes[o + 1] = Math.min(nx - 1, Math.floor((x + r) / SKY_TILE_PX)), y0 = boxes[o + 2] = Math.max(0, Math.floor((y - r) / SKY_TILE_PX)), y1 = boxes[o + 3] = Math.min(ny - 1, Math.floor((y + r) / SKY_TILE_PX));
    return (x1 - x0 + 1) * (y1 - y0 + 1);
  };
  const r = v.rotation, [A, B, C] = v.axes, [r0, r1, r2, r3, r4, r5, r6, r7, r8] = r as ArrayLike<number> & number[], [ex, ey, ez] = v.eye;
  for (let i = 0; i < list.length; i++) {
    if (galaxies >= most) { limited = true; break; }
    const s = list[i]!, share = weight ? weight[i]! : s.fade;
    if (!(share > 0)) continue;
    const ux = s.at[0] - ex, uy = s.at[1] - ey, uz = s.at[2] - ez;
    const dx = A[0] * ux + A[1] * uy + A[2] * uz, dy = B[0] * ux + B[1] * uy + B[2] * uz, dz = C[0] * ux + C[1] * uy + C[2] * uz;
    const depth = -(dx * r6! + dy * r7! + dz * r8!), distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(depth > 1e-3 * distance)) continue;
    const px = v.width / 2 + v.focal * (dx * r0! + dy * r1! + dz * r2!) / depth, py = v.height / 2 + v.focal * (dx * r3! + dy * r4! + dz * r5!) / depth;
    const half = halfLight(s), farthest = 3.25 + 5.5 * Math.max(half, s.ballKpc, s.discKpc) * nearer(s) * v.focal / distance / 1000;
    if (px + farthest < 0 || py + farthest < 0 || px - farthest >= v.width || py - farthest >= v.height || hidden.has(s.key)) continue;
    const look = coloursOf(s, waves, key), dim = dimming(distance, s.z) * share;
    const [sx, sy, sz] = s.axis, tx = A[0] * sx + A[1] * sy + A[2] * sz, ty = B[0] * sx + B[1] * sy + B[2] * sz, tz = C[0] * sx + C[1] * sy + C[2] * sz;
    const mu = Math.min(1, Math.abs(tx * dx + ty * dy + tz * dz) / distance), m2 = mu * mu;
    const nx3 = dy * tz - dz * ty, ny3 = dz * tx - dx * tz, nz3 = dx * ty - dy * tx;
    let ax = nx3 * r0! + ny3 * r1! + nz3 * r2!, ay = nx3 * r3! + ny3 * r4! + nz3 * r5!;
    const l = Math.sqrt(ax * ax + ay * ay); if (l > 1e-9 * distance) { ax /= l; ay /= l; } else { ax = 1; ay = 0; }
    const arcsec = ARCSEC / distance / 1000 * nearer(s), thin = Math.sqrt(m2 + (1 - m2) * det.whole(s.flat, 2)), ball = Math.sqrt(m2 + (1 - m2) * det.whole(s.round, 2)), phase = s.turn * 2 * Math.PI;
    const small = half * arcsec < 0.7 * pitch;
    const before = { rows, listed, sharps };
    for (let part = small ? 0 : 1; part <= (small ? 0 : 2); part++) {
      const rgb = part === 0 ? look.all : part === 1 ? look.ball : look.disc, top = part === 0 ? look.most : part === 1 ? look.ballMost : look.discMost;
      if (!(top > 0)) continue;
      const re = (part === 0 ? half : part === 1 ? s.ballKpc : s.discKpc) * arcsec, q = part === 1 || (part === 0 && s.ball[4]! > 0.5) ? ball : thin, sersic = part === 0 ? 1.2 : part === 1 ? 4 : 1, knots = part === 2 && PATCHY.has(s.kind) ? 1 : 0;
      const size = Math.max(re, 0.02 * pitch), reach = Math.max(3.25, size / pitch * (sersic > 1.5 ? 5.5 : 4.8));
      if (8 * (rows + 1) > records.length) grow();
      const o = 8 * rows, n = box(px, py, reach, o);
      if (!n) continue;
      listed += n; sharps += box(px, py, Math.min(reach, sharpReach(size / pitch, q, sersic, knots > 0) + 0.01), o + 4);
      records[o] = px; records[o + 1] = py; records[o + 2] = 1; records[o + 4] = ax; records[o + 5] = ay; records[o + 6] = phase; records[o + 7] = reach;
      for (let c = 0; c < 3; c++) sources[o + c] = dim * rgb[c]!;
      sources[o + 3] = size; sources[o + 4] = Math.max(0.05, q); sources[o + 5] = sersic; sources[o + 6] = knots; sources[o + 7] = s.z;
      rows++;
    }
    if (rows === before.rows) continue;
    if (16 * (first + Math.ceil((listed + sharps) / 4)) + 64 * rows > budget) {
      ({ rows, listed, sharps } = before);
      limited = true;
      break;
    }
    emitted.set(s.key, rows - before.rows);
    galaxies++;
  }
  for (let o = 0; o < 8 * rows; o += 4) {
    const counts = o % 8 ? sharp : whole;
    for (let y = boxes[o + 2]!; y <= boxes[o + 3]!; y++)
      for (let x = boxes[o]!; x <= boxes[o + 1]!; x++) counts[y * nx + x]!++;
  }
  if (16 * first > budget) {
    const data = new Float32Array(4);
    return { data, counts: { galaxies: 0, rows: 0, listed: 0, sharp: 0, most: 0, bytes: data.byteLength }, emitted, limited: true };
  }
  const lists = 4 * first + 8 * rows, rowsAt = Math.ceil((lists + listed + sharps) / 4), bytes = 16 * rowsAt + 32 * rows;
  const data = new Float32Array(bytes / 4), counts = { galaxies, rows, listed, sharp: sharps, most: whole.reduce((a, b) => Math.max(a, b), 0), bytes };
  data.set([nx, ny, first, 1]);
  for (let i = 0; i < rows; i++) records[8 * i + 3] = base + rowsAt + 2 * i;
  data.set(records.subarray(0, 8 * rows), 4 * first); data.set(sources.subarray(0, 8 * rows), 4 * rowsAt);
  let at = lists;
  for (let i = 0; i < whole.length; i++) { const n = whole[i]!; data[4 + 4 * i] = whole[i] = at; data[5 + 4 * i] = n; at += n; }
  for (let i = 0; i < sharp.length; i++) { const n = sharp[i]!; data[6 + 4 * i] = sharp[i] = at; data[7 + 4 * i] = n; at += n; }
  for (let i = 0, o = 0; i < rows; i++, o += 8) {
    for (let y = boxes[o + 2]!; y <= boxes[o + 3]!; y++) for (let x = boxes[o]!; x <= boxes[o + 1]!; x++) data[whole[y * nx + x]!++] = 2 * i;
    for (let y = boxes[o + 6]!; y <= boxes[o + 7]!; y++) for (let x = boxes[o + 4]!; x <= boxes[o + 5]!; x++) data[sharp[y * nx + x]!++] = 2 * i;
  }
  return { data, counts, emitted, limited };
}
let records = new Float64Array(8 * 1024), sources = new Float64Array(8 * 1024), boxes = new Int32Array(8 * 1024);
function grow() { const more = <T extends Float64Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(2 * a.length); b.set(a); return b; }; records = more(records); sources = more(sources); boxes = more(boxes); }

interface Colours { key: string; all: number[]; ball: number[]; disc: number[]; most: number; ballMost: number; discMost: number }
const colours = new WeakMap<Seen, Colours>();
export function coloursOf(s: Seen, waves: readonly number[], key: string): Colours {
  const old = colours.get(s);
  if (old?.key === key) return old;
  const all = waves.map(um => spectrumAt(s, um / (1 + s.z)) * hydrogen(um, s.z)), ball = all.map((x, c) => x * ballAt(s, waves[c]! / (1 + s.z))), disc = all.map((x, c) => x - ball[c]!);
  const made = { key, all, ball, disc, most: Math.max(...all), ballMost: Math.max(...ball), discMost: Math.max(...disc) };
  colours.set(s, made);
  return made;
}
function ballAt(s: Seen, um: number) { let i = 0; while (i < 7 && um > EDGES[i]!) i++; return s.ball[i]!; }
const EDGES = [0.19, 0.29, 0.41, 0.54, 0.68, 0.82, 1.3];

/** Light a square arcsecond of all galaxies too faint to be listed, from the catalogue's `mean` (KNOTS rows of 8 bands, light a comoving Mpc^3). */
export function unresolved(mean: Float32Array, knots: Float64Array, waves: readonly number[]): number[] {
  const chi = Array.from(knots, defaultCosmology().comovingMpc);
  return waves.map(um => {
    let sum = 0;
    for (let k = 0; k < knots.length; k++) {
      const z = knots[k]!, rest = um / (1 + z), d = ((chi[k + 1] ?? chi[k]!) - (chi[k - 1] ?? 0)) / 2;
      const row = mean.subarray(8 * k, 8 * k + 8);
      if (rest > 0.0912 && rest < 60 && row[4]! > 0) sum += NMGY * lightAt(row, 0, rest) / (1 + z) * hydrogen(um, z) * d;
    }
    return sum / (ARCSEC * ARCSEC);
  });
}

export function pickSpot(all: readonly Spot[], x: number, y: number, slack = 12): Spot | null {
  let best: Spot | null = null, least = Infinity;
  for (const s of all) {
    const d = det.hypot(s.x - x, s.y - y) / Math.max(slack, 2 * s.size);
    const rank = d - 0.1 * det.log10(Math.max(1e-12, s.flux));
    if (d <= 1 && rank < least) { least = rank; best = s; }
  }
  return best;
}

export interface SkyPicture { key: string; mean: number[]; data: Float32Array<ArrayBuffer>; points?: { key: string; records: Float32Array<ArrayBuffer>; weightKey: string; weights: Float32Array<ArrayBuffer> } }
export interface SkySource {
  detect?(limitNmgy: number): void;
  companions?(): readonly import('../catalogue/companions').Neighbour[];
  flatRows?(): import('../catalogue/rows').FlatCatalogue;
    readonly empty: boolean;
  /** Where the eye stands from home, Mpc in the universe's axes, and the scene's axes there: for the first light. */
  stands?(position: ArrayLike<number>, unitKpc: number): { at: Vec3;   place: Vec3; axes: readonly [Vec3, Vec3, Vec3] } | null;
  sky(eye: { width: number; height: number; focal: number; rotation: ArrayLike<number>; position: ArrayLike<number>; unitKpc: number }, waves: readonly number[], base: number,   points?: { reach2: number }): SkyPicture;
}

export function sharpReach(re: number, q: number, n: number, irregular: boolean): number {
  const first = n > 1.5 ? 0 : n > .8 ? 1 : 2, last = n > .8 ? 4 : 3;
  let reach = 0;
  for (let k = first; k <= last; k++) if (widths[k]! * re * Math.min(1, q) < 2.0001) reach = 4.25 * (widths[k]! * re + .6);
  if (irregular && re > .8 && .045 * re < 2.0001) reach = Math.max(reach, 1.6 * re + 4.25 * 2.6);
  return reach;
}
const widths = [.09, .32, .68, 1.2, 2.3];
