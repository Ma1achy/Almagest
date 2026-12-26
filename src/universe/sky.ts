// The catalogue as the sky behind the scene. Every galaxy listed is one entry of the catalogue; it goes into the
// buffers that the sky's shaders read (sky-and-lensing/sky-layers.wgsl, field-tiles.wgsl). There is no other sky of galaxies. Data only: no device, no page.
//
// A galaxy is at most two rows, its spheroid and its disc, each a smooth profile with the tilt of its own axis. Smaller
// than a pixel the same row is a point of the same light. Colours come from the entry's light in eight bands, shifted
// and dimmed by distance, and past them from its dust, its fast electrons and its X-ray stars.
import { addLight } from './census/starlight';
import { ENTRY_BYTES, type FarEntries, type Place, type Vec3 } from './interface';
import { hydrogen, lightAt, readFlux } from './light';
import { T0, zAtChi } from './cosmology';

/** nMgy of 10^6 r-band Suns at 1 Mpc (default_sed_v2.json, units). */
const NMGY = 1380.384265e-6;
export const HEADER_BYTES = 64;
export function headerTable() {
  const header = new Float32Array(HEADER_BYTES / 4);
  header[15] = HEADER_BYTES / 16;
  return header;
}
export const SKY_ROOM = 16 * 1024 * 1024;
const ARCSEC = 648000 / Math.PI, TILE = 16, MPC_PC = 1e6;

const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
/** Axes of a galaxy's disc in the universe's axes; the third is its spin. The rule of cloud/names-and-search (search/walk.ts), sign for
 *  sign, or a star found by its number would stand elsewhere than it is drawn. It takes `turn` as radians, so discs turn by up to 1 radian. */
export function axesOf(z: Vec3, turn: number): [Vec3, Vec3, Vec3] {
  let x = cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z); const l = Math.hypot(...x); x = x.map(v => v / l) as Vec3;
  const y = cross(z, x), C = Math.cos(turn), S = Math.sin(turn);
  return [x.map((v, i) => C * v + S * y[i]!) as Vec3, y.map((v, i) => C * v - S * x[i]!) as Vec3, z];
}

/** One listed galaxy. */
export interface Seen {
  /** `keyOf` its address. */ key: string; row: number; name: [hi: number, lo: number];
  /** Mpc from `Listing.from`. */ at: Vec3; axis: Vec3; turn: number; z: number; kind: number; satellite: boolean;
  /** Light after dust in the eight bands, r-band Suns. */ light: Float32Array;
  /** Share of the r light in the spheroid, by band 0..7. */ ball: Float32Array;
  /** Half-light radii, kpc. */ ballKpc: number; discKpc: number; /** Short over long axis, edge-on. */ flat: number; round: number;
  dustPower: number; dustK: number; radio: number; xray: number;
  /** Weight at the catalogue's cut, 0 to 1. */ fade: number;
}
const octahedral = (u: number, v: number): Vec3 => {
  let x = u, y = v; const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0) { x = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); }
  const l = Math.hypot(x, y, z); return [x / l, y / l, z / l];
};
/** Kinds with no smooth disc (light.ts KINDS). */
const PATCHY = new Set([4, 5, 7]);

/** A galaxy's address as text: the key of lists and links (as catalogue.ts keyOf, without loading it). */
export const keyOf = (a: { level: number; cell: Vec3; path: number[] }) => `${a.level}/${a.cell.join('/')}/${a.path.join('/')}`;

/** Mpc from a to b: cells first, so nothing large is rounded. */
export const between = (a: Place, b: Place): Vec3 => [0, 1, 2].map(i => b.cell[i]! - a.cell[i]! + (b.offset[i]! - a.offset[i]!) / MPC_PC) as Vec3;

/** Reads the 64 bytes and the light of each entry. */
export function readEntries(e: FarEntries, from: Place, most = Infinity): Seen[] {
  const v = new DataView(e.gpu), out: Seen[] = [], from0 = from.offset.map(x => x / MPC_PC);
  for (let i = 0; i < Math.min(e.count, most); i++) {
    const o = i * ENTRY_BYTES, flags = v.getUint16(o + 18, true), L = (w: number) => readFlux(v, o, w);
    const at = [0, 1, 2].map(a => v.getInt32(o + 4 * a, true) - from.cell[a]! + (e.offset[3 * i + a]! - from0[a]!)) as Vec3;
    const address = e.address.subarray(7 * i, 7 * i + 7), light = e.light.slice(8 * i, 8 * i + 8);
    const old = L(32), disc = L(34), mid = L(36), young = L(38), all = Math.max(1e-9, old + disc + mid + young);
    // The spheroid is made of old stars only: its share of each band is its share of the old light, thinned by the young light there.
    const recent = (mid + young) / all, ball = new Float32Array(8);
    for (let b = 0; b < 8; b++) { const y = recent * YOUNG[b]!; ball[b] = Math.min(1, old / Math.max(1e-9, old + disc) * (1 - recent) / (1 - recent + y)); }
    out.push({
      key: keyOf({ level: address[0]!, cell: [address[1]!, address[2]!, address[3]!], path: [...address.subarray(4)].filter(x => x >= 0) }),
      row: i, name: [e.name[2 * i]!, e.name[2 * i + 1]!], at, light, ball,
      axis: octahedral(v.getInt16(o + 24, true) / 32767, v.getInt16(o + 26, true) / 32767), turn: v.getUint16(o + 28, true) / 65536,
      z: 2 ** (v.getUint16(o + 30, true) / 5000) - 1, kind: flags >> 4 & 15, satellite: !!(flags & 1), fade: (flags >> 8) / 255,
      ballKpc: L(44) / 1000, discKpc: L(46) / 1000, flat: Math.min(1, 1.2 * v.getUint8(o + 48) / 255), round: v.getUint8(o + 49) / 255,
      dustPower: L(56), dustK: Math.max(5, v.getUint8(o + 54)), radio: L(58), xray: L(60) * 1e30,
    });
  }
  return out;
}
/** Light by band of stars of the last billion years over that of older ones, both 1 in r and of solar metals (universe/census/starlight.ts). */
const YOUNG = (() => {
  const young = new Float64Array(8), old = new Float64Array(8);
  addLight(1, 0, 1e9, 0, young); addLight(1, 1e9, 1.2e10, 0, old);
  return Array.from(young, (y, b) => y / young[4]! / (old[b]! / old[4]!));
})();
/** Seen light in eight bands of a galaxy known only by its r light, the share of it under a billion years old, and its spheroid's share. */
export function plainLight(suns: number, recent: number): Float32Array {
  const old = new Float64Array(8); addLight(1, 1e9, 1.2e10, 0, old);
  return Float32Array.from(old, (o, b) => suns * o / old[4]! * (1 - recent + recent * YOUNG[b]!));
}
export const ballShare = (ball: number, recent: number) => Float32Array.from(YOUNG, y => Math.min(1, ball / (1 - recent + recent * y)));

// --- colour --------------------------------------------------------------------------------------------------
const HC_K = 14387.77; // um K
/** nu B_nu / (sigma T^4 / pi), the share of a black body's power per ln(wavelength). */
const body = (um: number, T: number) => { const x = HC_K / (um * T); return x > 600 ? 0 : 15 / Math.PI ** 4 * x ** 4 / Math.expm1(Math.max(1e-9, x)); };
/** nu L_nu of the Sun at the r band, Lsun. */
const SUN_R = 0.71, R_UM = 0.6166, R_HZ = 2.99792458e14 / R_UM, LSUN_W = 3.828e26;
/** Light per frequency at a rest wavelength, r-band Suns: stars, dust, fast electrons, X-ray stars. Laws of docs/universe-catalogue.md section 4. */
export function spectrumAt(s: Pick<Seen, 'light' | 'dustPower' | 'dustK' | 'radio' | 'xray'>, um: number): number {
  let sum = um > 0.0912 && um < 60 ? lightAt(s.light, 0, um) : 0;
  // Grains with emissivity rising as 1/lambda^1.6: the share per ln(wavelength), normalised by its own sum.
  if (um > 3) sum += s.dustPower * grey(um, s.dustK) / SUN_R * (um / R_UM);
  const unit = SUN_R * LSUN_W / R_HZ; // W/Hz
  if (um > 100) sum += s.radio / unit * (um / 214137) ** 0.75;
  // 2 to 10 keV with a photon index of 1.8, down to 0.1 keV and up to 100.
  const keV = 1.23984198e-3 / um;
  if (keV > 0.1 && keV < 100) sum += s.xray * 1e-7 / unit * keV ** -0.8 * XRAY;
  return sum;
}
/** 1/Hz at 1 keV of a photon index 1.8 holding 1 in 2 to 10 keV. */
const XRAY = 0.2 / (10 ** 0.2 - 2 ** 0.2) / 2.41799e17;
const greys = new Map<number, number>();
function grey(um: number, T: number) {
  let n = greys.get(T);
  if (n === undefined) { n = 0; for (let i = 0; i < 200; i++) { const l = 3 * 10 ** (3.5 * i / 199); n += body(l, T) * (l / 100) ** -1.6 * Math.LN10 * 3.5 / 199; } greys.set(T, n); }
  return body(um, T) * (um / 100) ** -1.6 / n;
}
/** nMgy of one Sun's r light per frequency at a comoving distance, for a source at redshift z seen by an eye of today: 1 / d_L^2 times the band's own stretch. */
export const dimming = (mpc: number, z: number) => NMGY / (mpc * mpc * (1 + z));
/** nMgy a square arcsecond of the light of the early universe, for an eye at redshift zEye. First form: one temperature, no ripples. */
export function firstLight(um: number, zEye = 0): number {
  const T = T0 * (1 + zEye), x = HC_K / (um * T);
  if (!(um > 0) || x > 600) return 0;
  // 2 h nu^3 / c^2 in W / m^2 / Hz / sr, then to nMgy of 3.631e-32 W / m^2 / Hz
  const nu = 2.99792458e14 / um, B = 2 * 6.62607015e-34 * nu ** 3 / 2.99792458e8 ** 2 / Math.expm1(x);
  return B / ARCSEC ** 2 / 3.6307805e-32;
}

// --- the picture's lists -------------------------------------------------------------------------------------
export interface View {
  width: number; height: number; focal: number;
  /** Rows right, down and back, in the scene's axes. */ rotation: ArrayLike<number>;
  /** Mpc from `Listing.from`, in universe axes. */ eye: Vec3;
  /** Rows of the scene's axes in universe axes. */ axes: readonly [Vec3, Vec3, Vec3];
}
export interface Spot { seen: Seen; x: number; y: number; /** Half-light radius, px. */ size: number; /** Mpc. */ distance: number; /** nMgy in the middle band. */ flux: number }
export interface Listing { from: Place; galaxies: Seen[] }
/** Counts of the last list made, for the cost table. */
export interface Counts { galaxies: number; rows: number; listed: number; sharp: number; most: number; bytes: number }

/**
 * How much larger on the sky a galaxy stands than its size over its distance of today: it was nearer when the light left, by 1 + z. Its light is the same on a face (1 + z)^2 as large, so per frequency it is (1 + z)^3 fainter for its area.
 */
const nearer = (s: Seen) => 1 + s.z;
export const halfLight = (s: Seen) => Math.max(s.discKpc * (1 - s.ball[4]!) + s.ballKpc * s.ball[4]!, 1e-3);
/** Where a galaxy stands in the picture, or null behind the eye. */
export function project(v: View, at: Vec3): { x: number; y: number; depth: number; d: Vec3; distance: number } | null {
  const u = [at[0] - v.eye[0], at[1] - v.eye[1], at[2] - v.eye[2]], r = v.rotation;
  const d = v.axes.map(a => a[0] * u[0]! + a[1] * u[1]! + a[2] * u[2]!) as Vec3;
  const depth = -(d[0] * r[6]! + d[1] * r[7]! + d[2] * r[8]!), distance = Math.hypot(...d);
  if (!(depth > 1e-3 * distance)) return null;
  return { x: v.width / 2 + v.focal * (d[0] * r[0]! + d[1] * r[1]! + d[2] * r[2]!) / depth, y: v.height / 2 + v.focal * (d[0] * r[3]! + d[1] * r[4]! + d[2] * r[5]!) / depth, depth, d, distance };
}
type Projected = NonNullable<ReturnType<typeof project>>;
const sizeAt = (v: View, s: Seen, distance: number) => halfLight(s) * nearer(s) / 1000 / distance * v.focal;
/** Half-light radius in pixels by distance alone, wherever the eye looks. */
export const sizeAround = (v: View, s: Seen, at: Vec3 = s.at) => sizeAt(v, s, Math.hypot(at[0] - v.eye[0], at[1] - v.eye[1], at[2] - v.eye[2]));
/** Outside of the picture with all of its light. */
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
    // The scene's own by its distance alone: a turn of the head must not take the eye out of the galaxy it is in.
    if (s.key === key) { ownPx = sizeAround(v, s); continue; }
    const p = project(v, s.at);
    if (!p) continue;
    const size = sizeAt(v, s, p.distance);
    if (beside(v, p, size)) continue;
    if (size > bestPx) { bestPx = size; best = s.key; }
  }
  return { ownPx, bestPx, best };
}

/** All listed galaxies that touch the picture, with their size on it. */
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

/**
 * The sky's buffer from its base on: a header, a list a tile of 16 pixels (all of a source, and its sharp part), the records,
 * the lists, and after them the sources' own two rows. `base` is the
 * index of the first row in the whole buffer. `hidden`: keys the march draws; `most` bounds the list; `emitted`: rows of each galaxy that has any; `weight`: of each galaxy, in the place of its own `fade`: what is not drawn as a point (points.ts).
 */
export function skyTable(v: View, list: readonly Seen[], waves: readonly number[], base: number, hidden: ReadonlySet<string>, most = Infinity, weight?: ArrayLike<number>, roomBytes = SKY_ROOM) {
  const nx = Math.ceil(v.width / TILE), ny = Math.ceil(v.height / TILE), first = 1 + nx * ny, pitch = ARCSEC / v.focal;
  const emitted = new Map<string, number>();
  let limited = false;
  const budget = Math.min(roomBytes, SKY_ROOM);
  const whole = new Uint32Array(nx * ny), sharp = new Uint32Array(nx * ny), key = waves.join();
  let galaxies = 0, listed = 0, sharps = 0, rows = 0;
  const box = (x: number, y: number, r: number, o: number) => {
    if (x + r < 0 || y + r < 0 || x - r >= v.width || y - r >= v.height || !(r > 0)) { boxes[o] = boxes[o + 2] = 1; boxes[o + 1] = boxes[o + 3] = 0; return 0; }
    const x0 = boxes[o] = Math.max(0, Math.floor((x - r) / TILE)), x1 = boxes[o + 1] = Math.min(nx - 1, Math.floor((x + r) / TILE)), y0 = boxes[o + 2] = Math.max(0, Math.floor((y - r) / TILE)), y1 = boxes[o + 3] = Math.min(ny - 1, Math.floor((y + r) / TILE));
    return (x1 - x0 + 1) * (y1 - y0 + 1);
  };
  const r = v.rotation, [A, B, C] = v.axes, [r0, r1, r2, r3, r4, r5, r6, r7, r8] = r as ArrayLike<number> & number[], [ex, ey, ez] = v.eye;
  for (let i = 0; i < list.length; i++) {
    if (galaxies >= most) { limited = true; break; }
    const s = list[i]!, share = weight ? weight[i]! : s.fade;
    if (!(share > 0)) continue;
    // Where it stands: scene axes, then the picture. As `project`, without its objects.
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
    // The long axis is the line of nodes: across both the sight line and the galaxy's axis.
    const nx3 = dy * tz - dz * ty, ny3 = dz * tx - dx * tz, nz3 = dx * ty - dy * tx;
    let ax = nx3 * r0! + ny3 * r1! + nz3 * r2!, ay = nx3 * r3! + ny3 * r4! + nz3 * r5!;
    const l = Math.sqrt(ax * ax + ay * ay); if (l > 1e-9 * distance) { ax /= l; ay /= l; } else { ax = 1; ay = 0; }
    const arcsec = ARCSEC / distance / 1000 * nearer(s), thin = Math.sqrt(m2 + (1 - m2) * s.flat ** 2), ball = Math.sqrt(m2 + (1 - m2) * s.round ** 2), phase = s.turn * 2 * Math.PI;
    // Smaller than a pixel, one row holds both parts.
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
// Room for the rows of one table, kept between frames; the table itself is a copy.
let records = new Float64Array(8 * 1024), sources = new Float64Array(8 * 1024), boxes = new Int32Array(8 * 1024);
function grow() { const more = <T extends Float64Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(2 * a.length); b.set(a); return b; }; records = more(records); sources = more(sources); boxes = more(boxes); }

interface Colours { key: string; all: number[]; ball: number[]; disc: number[]; most: number; ballMost: number; discMost: number }
const colours = new WeakMap<Seen, Colours>();
/** Its light in the picture's channels before distance, whole and by part. It hangs on the bands alone, so a moving eye asks once. */
export function coloursOf(s: Seen, waves: readonly number[], key: string): Colours {
  const old = colours.get(s);
  if (old?.key === key) return old;
  const all = waves.map(um => spectrumAt(s, um / (1 + s.z)) * hydrogen(um, s.z)), ball = all.map((x, c) => x * ballAt(s, waves[c]! / (1 + s.z))), disc = all.map((x, c) => x - ball[c]!);
  const made = { key, all, ball, disc, most: Math.max(...all), ballMost: Math.max(...ball), discMost: Math.max(...disc) };
  colours.set(s, made);
  return made;
}
/** Share of the spheroid at a rest wavelength: the nearest band's. */
function ballAt(s: Seen, um: number) { let i = 0; while (i < 7 && um > EDGES[i]!) i++; return s.ball[i]!; }
const EDGES = [0.19, 0.29, 0.41, 0.54, 0.68, 0.82, 1.3];

/** Light a square arcsecond of all galaxies too faint to be listed, from the catalogue's `mean` (KNOTS rows of 8 bands, light a comoving Mpc^3). */
export function unresolved(mean: Float32Array, knots: Float64Array, waves: readonly number[]): number[] {
  const chi = Array.from(knots, chiOf);
  return waves.map(um => {
    let sum = 0;
    for (let k = 0; k < knots.length; k++) {
      const z = knots[k]!, rest = um / (1 + z), d = ((chi[k + 1] ?? chi[k]!) - (chi[k - 1] ?? 0)) / 2;
      const row = mean.subarray(8 * k, 8 * k + 8);
      if (rest > 0.0912 && rest < 60 && row[4]! > 0) sum += NMGY * lightAt(row, 0, rest) / (1 + z) * hydrogen(um, z) * d;
    }
    return sum / ARCSEC ** 2;
  });
}
const chiOf = (z: number) => { let a = 0, b = 14200; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (zAtChi(m) < z) a = m; else b = m; } return (a + b) / 2; };

/** The galaxy under a point of the picture: the nearest whose light reaches it, small ones within `slack` pixels. */
export function pickSpot(all: readonly Spot[], x: number, y: number, slack = 12): Spot | null {
  let best: Spot | null = null, least = Infinity;
  for (const s of all) {
    const d = Math.hypot(s.x - x, s.y - y) / Math.max(slack, 2 * s.size);
    // of two in reach, the brighter unless the other is much nearer the point
    const rank = d - 0.1 * Math.log10(Math.max(1e-12, s.flux));
    if (d <= 1 && rank < least) { least = rank; best = s; }
  }
  return best;
}

/** A picture's sky: rows and their lists, the even light of the rest, and the galaxies that are points. `records` and `weights` change with their keys alone. */
export interface SkyPicture { key: string; mean: number[]; data: Float32Array<ArrayBuffer>; points?: { key: string; records: Float32Array<ArrayBuffer>; weightKey: string; weights: Float32Array<ArrayBuffer> } }
/** What the renderer asks of whoever holds the listing (session/universe.ts). */
export interface SkySource {
  detect?(limitNmgy: number): void;
  companions?(): readonly import('./companions').Neighbour[];
  flatCatalogue?(): Float64Array;
  /** Nothing of the scene is drawn: the eye is between galaxies, or the next one is still being made. */ readonly empty: boolean;
  /** Where the eye stands from home, Mpc in the universe's axes, and the scene's axes there: for the first light. */
  stands?(position: ArrayLike<number>, unitKpc: number): { at: Vec3; /** The same from the universe's own zero. */ place: Vec3; axes: readonly [Vec3, Vec3, Vec3] } | null;
  /** `position`: the eye in scene units; `unitKpc`: comoving kpc in one. `key` changes with the data. */
  sky(eye: { width: number; height: number; focal: number; rotation: ArrayLike<number>; position: ArrayLike<number>; unitKpc: number }, waves: readonly number[], base: number, /** `reach2` of points.ts, and that no bent light asks for all of them as rows. */ points?: { reach2: number }): SkyPicture;
}

/**
 * At most how many pixels from a source's centre the light goes that the scene pass draws at
 * full resolution (the rest is drawn on cells of two pixels). The shader's own bound
 * (sky-layers.wgsl, sharp_reach) knows each knot; here they lie anywhere they may.
 */
export function sharpReach(re: number, q: number, n: number, irregular: boolean): number {
  const first = n > 1.5 ? 0 : n > .8 ? 1 : 2, last = n > .8 ? 4 : 3;
  let reach = 0;
  for (let k = first; k <= last; k++) if (widths[k]! * re * Math.min(1, q) < 2.0001) reach = 4.25 * (widths[k]! * re + .6);
  if (irregular && re > .8 && .045 * re < 2.0001) reach = Math.max(reach, 1.6 * re + 4.25 * 2.6);
  return reach;
}
const widths = [.09, .32, .68, 1.2, 2.3];
