// Rock with sides: a body cut by beds and by two sets of joints into blocks, each block there or gone.
// A smooth outline says how far the rock reaches; a block stands if its middle lies inside. Ledges, corners, overhangs and gaps then follow by themselves,
// as they do in a quarry or a cliff. The same cut (which block, which bed, how far to the joint) is what the skin asks, so shape and pattern agree.
// Laws: joints stop at beds and are spaced in proportion to bed thickness (search summaries: joint-spacing statistics papers and USGS reports); soft beds stand back; some joints run through several beds.
import { bit, hash, hash3, n3, smooth } from '../land-kinds/lib.ts';

export interface Cut {
  seed: number; /** mean bed thickness, m; for rock without beds, the spacing of its flat-lying joints */ bed: number; /** how uneven beds are, 0 even .. 1 */ uneven: number;
  /** share of partings that are missing: 0 all beds alike in kind, 0.5 many massive ones */ massive?: number;
  /** joint spacing over bed thickness, for the two sets */ wide: number; long: number; /** direction of the first set, radians, and the angle between the sets */ way: number; angle: number;
  /** for rock without beds: upright joints come first, `bed` is their spacing, and the flat ones stop at them */ stand?: boolean;
  /** slope of the beds, rise over run, and its direction */ dip: number; dipWay: number;
  /** how far soft beds stand back, m */ back: number; /** how unevenly blocks have gone, m */ ragged: number; /** a block stands even if its middle is this far outside the outline, m; it is then trimmed to the face. For blocks much deeper than the wall is uneven */ keep?: number; /** joint opening, m */ open: number; /** corners worn round to this radius, m */ worn: number; /** roughness of the break at 1 m, m */ rough: number; /** how sharp the small facets on a break still are: 1 fresh, 0 weathered smooth (granite) */ fresh?: number;
  /** signed distance to the smooth outline, m, negative inside; about right is enough */ outline(x: number, y: number, z: number): number;
}
/** What the last question found: the block nearest to the point. */
/** Set while stored distances are made: look two blocks further each way, so that the number holds over metres. */
export const ASK = { wide: false };
export const HIT = { id: 0, bed: 0, hard: 0, /** 0..1 up through the bed */ up: 0, /** m along the face to the nearest joint or parting */ edge: 9, /** thickness of the bed, m */ thick: 1 };
const M = 1 << 15;
interface Frame { ax: number; ay: number; az: number; bx: number; by: number; bz: number; cx: number; cy: number; cz: number; keys: Float64Array; on: Int8Array }
const frames = new WeakMap<Cut, Frame>();
function frame(C: Cut): Frame { let f = frames.get(C); if (!f) { const l = 1 / Math.sqrt(1 + C.dip * C.dip); let dx = -C.dip * Math.cos(C.dipWay) * l, dy = -C.dip * Math.sin(C.dipWay) * l, dz = l; const w = (a: number) => { const x = Math.cos(a), y = Math.sin(a), q = x * dx + y * dy, X = x - q * dx, Y = y - q * dy, Z = -q * dz, m = 1 / Math.hypot(X, Y, Z); return [X * m, Y * m, Z * m] as const; }, up = [0.06, 0.03, 0.9977] as const, side = [Math.cos(C.way), Math.sin(C.way), -0.06 * Math.cos(C.way) - 0.03 * Math.sin(C.way)] as const, back = [-Math.sin(C.way), Math.cos(C.way), 0.06 * Math.sin(C.way) - 0.03 * Math.cos(C.way)] as const, a = C.stand ? up : w(C.way), b = C.stand ? back : w(C.way + C.angle); if (C.stand) { dx = side[0]; dy = side[1]; dz = side[2]; } f = { ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2], cx: dx, cy: dy, cz: dz, keys: new Float64Array(M).fill(NaN), on: new Int8Array(M) }; frames.set(C, f); } return f; }
/** Border number i of a row: even spacing pushed about. */
const line = (i: number, s: number, j: number) => i + j * (bit(hash(i, 3, s), 0) - 0.5);
/** Which stretch of the row holds u. */
const stretch = (u: number, s: number, j: number) => { const i = Math.floor(u); return u < line(i, s, j) ? i - 1 : u >= line(i + 1, s, j) ? i + 1 : i; };
/** Is parting k missing? Then the beds on both sides are one: thin beds lie beside massive ones. */
const gone = (C: Cut, k: number) => C.massive !== undefined && bit(hash(k, 21, C.seed), 0) < C.massive;
const bottom = (C: Cut, k: number) => { let q = 0; while (q < 4 && gone(C, k)) { k--; q++; } return k; }, top = (C: Cut, k: number) => { k++; let q = 0; while (q < 4 && gone(C, k)) { k++; q++; } return k; };
/** Joints of bed k run on from the bed below or above in two cases of three, so lines go through several beds before they shift. */
const rowSeed = (C: Cut, k: number, set: number) => hash((k + set * 7) >> (bit(hash(k >> 2, set, C.seed), 0) < 0.6 ? 2 : 0), set, C.seed + 1);
export const hardness = (C: Cut, k: number) => bit(hash(k, 11, C.seed), 10);
// source: the nearest centre is within sqrt(3) * (.5 + .35). Including the .10 bevel and .35 jitter
// puts contributing cell centres within two pitches on each axis, at most four per axis.
const distances = new Float64Array(4 ** 3), heights = new Float64Array(4 ** 3);
const nearestFirst = [0, -1, 1, -2, 2];
const bound = (x: number) => Math.max(0, Math.abs(x) - .35) ** 2;
/** Height of a surface broken into flat facets about l wide, each tilted its own way (slope up to `lean`), meeting in low steps (`step`, of its tilt). */
export function facets(x: number, y: number, z: number, l: number, lean: number, s: number, step = 0.7): number {
  const X = x / l, Y = y / l, Z = z / l, bevel = .10;
  let best = 3 * .85 ** 2, count = 0;
  for (const dk of nearestFirst) {
    const k = Math.floor(Z) + dk, dz = Z - k - .5, z2 = bound(dz);
    if (z2 > best + bevel) continue;
    for (const dj of nearestFirst) {
      const j = Math.floor(Y) + dj, dy = Y - j - .5, yz2 = z2 + bound(dy);
      if (yz2 > best + bevel) continue;
      for (const di of nearestFirst) {
        const i = Math.floor(X) + di, dx = X - i - .5;
        if (yz2 + bound(dx) > best + bevel) continue;
        const h = hash3(i, j, k, s);
        const u = dx - .7 * (bit(h, 0) - .5), v = dy - .7 * (bit(h, 10) - .5), w = dz - .7 * (bit(h, 20) - .5);
        const d = u * u + v * v + w * w;
        if (d > best + bevel) continue;
        best = Math.min(best, d);
        const g = hash(h, 1, s);
        distances[count] = d;
        heights[count++] = ((bit(g, 0) - .5) * u + (bit(g, 10) - .5) * v + (bit(g, 20) - .5) * w) * 2 + step * (bit(g, 5) - .5);
      }
    }
  }
  let height = 0, total = 0;
  for (let i = 0; i < count; i++) {
    // source: the two planes meet with shares (1 + e)/2 and (1 - e)/2. Use the same ratio at triple joints.
    const e = smooth(0, bevel, distances[i]! - best), weight = (1 - e) / (1 + e);
    height += heights[i]! * weight;
    total += weight;
  }
  return l * lean * height / total;
}
/** Where a block is cut by the face of the cliff it parts along flat planes, not along a smooth skin. */
const part = (C: Cut, X: number, Y: number, Z: number) => { const L = C.bed; return 0.147 * C.ragged * n3(X / (3.1 * L), Y / (3.1 * L), Z / (2.2 * L), C.seed + 95) + facets(X, Y, Z, 1.3 * L, 0.45, C.seed + 96); };
/** One bed, and the row of first joints in it. */
interface Bed { k: number; lo: number; hi: number; T: number; hard: number; La: number; Lb: number; sa: number; oa: number }
const bedOf = (C: Cut, k: number): Bed => { const L = C.bed, s = C.seed, U = C.uneven * 0.9, lo = line(k, s + 2, U) * L, hi = line(top(C, k), s + 2, U) * L, T = hi - lo, sa = rowSeed(C, k, 1); return { k, lo, hi, T, hard: hardness(C, k), La: C.wide * (0.45 * L + 0.55 * T) * (T > 2 * L ? 0.7 : 1), Lb: C.long * (0.45 * L + 0.55 * T), sa, oa: bit(sa, 0) }; };
/** The second joints between two of the first. */
const crossSeed = (C: Cut, i: number, k: number) => hash(rowSeed(C, k, 2), bit(hash(i, k, C.seed), 0) < 0.45 ? i : 0, 5);
/** Does this block stand? Its middle must lie inside the outline, the face must leave most of it, and something must hold it: the block really under its middle, asked in turn, or for some the rock behind. */
function here(C: Cut, F: Frame, i: number, j: number, k: number, deep: number): number {
  const L = C.bed, s = C.seed, id = hash3(i, j, k, s + 9), slot = id & (M - 1), key = (i * 1048576 + j) * 4096 + k; if (F.keys[slot] === key) return F.on[slot]!;
  const G = bedOf(C, k), sb = crossSeed(C, i, k), ob = bit(sb, 0), A = (0.5 * (line(i, G.sa, 0.75) + line(i + 1, G.sa, 0.75)) - G.oa) * G.La, B = (0.5 * (line(j, sb, 0.75) + line(j + 1, sb, 0.75)) - ob) * G.Lb - 0.10 * (bit(sb, 20) - 0.5) * A /* the slant of the second joints */, D = 0.5 * (G.lo + G.hi), ca = C.stand ? 0 : Math.cos(C.angle), sn = C.stand ? 1 : Math.sin(C.angle);
  const p = (A - B * ca) / (sn * sn), r = (B - A * ca) / (sn * sn), x = p * F.ax + r * F.bx + D * F.cx, y = p * F.ay + r * F.by + D * F.cy, z = p * F.az + r * F.bz + D * F.cz, keep = C.keep ?? 0, soft = C.back * (1 - G.hard), O = C.outline(x, y, z);   // the middle of the block, back in the world
  const stands = O + soft + C.ragged * (0.42 * n3(x / (3.1 * L), y / (3.1 * L), z / (2.2 * L), s + 95) + 0.14 * (bit(id, 0) - 0.5)) < keep && O + soft * 0.8 - L * (0.05 + 0.4 * bit(id, 20) ** 2) + part(C, x, y, z) < keep - 0.15 * L /* trimmed past its middle it would be only a chip */;
  let on = stands ? 1 : 0; const low = O < -reachOf(C) - C.back - C.ragged; if (on && !low && deep < 40) { // straight down: into the bed below (for rock without beds "down" is still the world's down)
    const at = (X: number, Y: number, Z: number): number => { const a = X * F.ax + Y * F.ay + Z * F.az, b = X * F.bx + Y * F.by + Z * F.bz, c = X * F.cx + Y * F.cy + Z * F.cz, k2 = bottom(C, stretch(c / L, s + 2, C.uneven * 0.9)), g = bedOf(C, k2), m = 0.5 * (g.lo + g.hi), a2 = a + (c - m) * 0.36 * (bit(g.sa, 10) - 0.5), i2 = stretch(a2 / g.La + g.oa, g.sa, 0.75), q = crossSeed(C, i2, k2), b2 = b + (c - m) * 0.30 * (bit(q, 10) - 0.5) + 0.10 * (bit(q, 20) - 0.5) * a2, j2 = stretch(b2 / g.Lb + bit(q, 0), q, 0.75); return i2 === i && j2 === j && k2 === k ? -1 : here(C, F, i2, j2, k2, deep + 1); };
    F.keys[slot] = key; F.on[slot] = 0;   // while it is being asked it holds nothing up: two blocks cannot carry each other
    let under = -1; for (let d = 0.3, n = 0; under < 0 && n < 14; n++, d += 0.3) under = at(x, y, z - d * L); on = under === 0 ? 0 : 1;
    if (!on && bit(id, 10) < 0.6) { const e = 0.1 * L, gx = (C.outline(x + e, y, z) - O) / e, gy = (C.outline(x, y + e, z) - O) / e, g = Math.hypot(gx, gy); if (g > 0.5) { let back = -1; for (let d = 0.3, n = 0; back < 0 && n < 14; n++, d += 0.3) { const u = x - gx / g * d * L, v = y - gy / g * d * L; back = C.outline(u, v, z) < -0.25 * L && C.outline(u, v, z + 1.5 * L) < 0 ? at(u, v, z) : 0; } on = back === 1 ? 1 : 0; } } }
  F.keys[slot] = key; F.on[slot] = on; return on;
}
const halfOf = (C: Cut) => 0.62 * C.bed * Math.hypot(C.wide, C.long, 1) * (C.massive ? 1.5 : 1), reachOf = (C: Cut) => halfOf(C) + 0.6 * C.ragged + (C.keep ?? 0);
/** Signed distance to the blocks, m. fp: pixel size; where a block is only a few pixels wide the smooth outline takes over. */
export function blocks(C: Cut, x: number, y: number, z: number, fp: number): number {
  const O = C.outline(x, y, z), L = C.bed, reach = reachOf(C); HIT.edge = 9; if (O > reach + 0.25 * L) return O - reach; if (O < -reach - C.back - C.ragged) return Math.max(O, -L);   // a standing block has its middle inside the outline, so none is nearer than this
  const far = smooth(0.20, 0.45, fp / L); if (far >= 1) return O;
  const F = frame(C), s = C.seed, w = 0.05 * L, q = 0.23 / L, wx = w * n3(x * q, y * q, z * q, s + 91), wy = w * n3(x * q + 7, y * q, z * q, s + 92), X = x + wx, Y = y + wy, Z = z + 0.7 * w * n3(x * q * 0.6, y * q * 0.6, z * q + 5, s + 93);
  const a_ = X * F.ax + Y * F.ay + Z * F.az, b_ = X * F.bx + Y * F.by + Z * F.bz, c = X * F.cx + Y * F.cy + Z * F.cz, U = C.uneven * 0.9, k0 = bottom(C, stretch(c / L, s + 2, U)), k1 = top(C, k0), ca = C.stand ? 0 : Math.cos(C.angle), sn = C.stand ? 1 : Math.sin(C.angle);
  const parted = Math.abs(O) < reach ? part(C, X, Y, Z) : 0;
  let best = 9e9, inside = false, hId = 0, hBed = 0, hHard = 0, hUp = 0, hThick = 1, hEdge = 9; const wearing = C.worn, slit = 0.5 * C.open;
  const cMid = c / L - 0.5 * (line(k0, s + 2, U) + line(k1, s + 2, U));
  const wide = ASK.wide, from = wide ? -2 : 0, to = wide ? 3 : 2; for (let kk = from; kk < to; kk++) { let k = k0; if (wide) { for (let q = 0; q < kk; q++) k = top(C, k); for (let q = 0; q > kk; q--) k = bottom(C, k - 1); } else if (kk) k = cMid > 0 ? k1 : bottom(C, k0 - 1); const lo = line(k, s + 2, U) * L, hi = line(top(C, k), s + 2, U) * L, T = hi - lo, hard = hardness(C, k), La = C.wide * (0.45 * L + 0.55 * T) * (T > 2 * L ? 0.7 : 1), sa = rowSeed(C, k, 1), oa = bit(sa, 0), a = a_ + (c - 0.5 * (lo + hi)) * 0.36 * (bit(sa, 10) - 0.5), i0 = stretch(a / La + oa, sa, 0.75);
    const aMid = a / La + oa - 0.5 * (line(i0, sa, 0.75) + line(i0 + 1, sa, 0.75)), iStep = aMid > 0 ? 1 : -1;
    for (let ii = from; ii < to; ii++) { const i = wide ? i0 + ii : i0 + ii * iStep, a0 = (line(i, sa, 0.75) - oa) * La, a1 = (line(i + 1, sa, 0.75) - oa) * La, Lb = C.long * (0.45 * L + 0.55 * T), sb = hash(rowSeed(C, k, 2), bit(hash(i, k, s), 0) < 0.45 ? i : 0, 5), ob = bit(sb, 0), b = b_ + (c - 0.5 * (lo + hi)) * 0.30 * (bit(sb, 10) - 0.5) + 0.10 * (bit(sb, 20) - 0.5) * a, j0 = stretch(b / Lb + ob, sb, 0.75);
      const bMid = b / Lb + ob - 0.5 * (line(j0, sb, 0.75) + line(j0 + 1, sb, 0.75)), jStep = bMid > 0 ? 1 : -1;
      for (let jj = from; jj < to; jj++) { const j = wide ? j0 + jj : j0 + jj * jStep, b0 = (line(j, sb, 0.75) - ob) * Lb, b1 = (line(j + 1, sb, 0.75) - ob) * Lb, id = hash3(i, j, k, s + 9), slot = id & (M - 1), key = (i * 1048576 + j) * 4096 + k, on = F.keys[slot] === key ? F.on[slot]! : here(C, F, i, j, k, 0);
        // box in the frame of the joints; corners rounded
        const near = (id2: number) => slit * (bit(id2, 5) < 0.62 ? 0.12 : 0.5 + 1.6 * bit(id2, 15)), u = Math.max(a0 - a + near(hash(i, sa, 1)), a - a1 + near(hash(i + 1, sa, 1))), v = Math.max(b0 - b + near(hash(j, sb, 1)), b - b1 + near(hash(j + 1, sb, 1))), t = Math.max(lo - c, c - hi) + slit * 0.6, soft = wearing * (1.5 - hard); if (!kk && !ii && !jj) { hId = id; hBed = k; hHard = hard; hUp = (c - lo) / T; hThick = T; { const near1 = -Math.max(u, v, t), near2 = -Math.max(Math.min(u, v), Math.min(Math.max(u, v), t)); hEdge = near1 < 3 * C.rough + 0.02 ? near2 : near1; } /* on an outer face the nearest joint plane is the face itself: what counts is the next one */  inside = !!on; }
        if (!on) continue; const own = C.back * (1 - hard) * 0.8 - L * (0.05 + 0.4 * bit(id, 20) ** 2), P = u + soft, Q = v + soft, R = t + soft, d = Math.hypot(Math.max(P, 0), Math.max(Q, 0), Math.max(R, 0)) + Math.min(Math.max(P, Q, R), 0) - soft; let cut = O + own + parted; const near0 = Math.max(d, cut); if (near0 < best && near0 < 0.1 * L && cut > -0.35 * L) { // a step in the broken face can cut a sliver off its own block: it fell. A little further in towards the middle there must be rock
            const ma = 0.5 * (a0 + a1) - a, mb = 0.5 * (b0 + b1) - b, mc = 0.5 * (lo + hi) - c, p = (ma - mb * ca) / (sn * sn), r = (mb - ma * ca) / (sn * sn), gx = p * F.ax + r * F.bx + mc * F.cx, gy = p * F.ay + r * F.by + mc * F.cy, gz = p * F.az + r * F.bz + mc * F.cz, g = 1 / Math.max(1e-6, Math.hypot(gx, gy, gz)); for (const q of [0.12, 0.28]) { const e = Math.min(1, q * L * g), x1 = X + gx * e, y1 = Y + gy * e, z1 = Z + gz * e; cut = Math.max(cut, C.outline(x1, y1, z1) + own + part(C, x1, y1, z1)); } }
          const dd = Math.max(d, cut); if (dd < best) { best = dd; if ((kk || ii || jj) && !inside) { hId = id; hBed = k; hHard = hard; hUp = Math.min(1, Math.max(0, (c - lo) / T)); hThick = T; } } } } }
  HIT.id = hId; HIT.bed = hBed; HIT.hard = hHard; HIT.up = hUp; HIT.thick = hThick; HIT.edge = hEdge;   // written last: an outline may itself be a cut body
  let d = Math.min(best, Math.max(O - reach, (wide ? 1.5 : 0.3) * L * Math.min(1, C.wide, C.long)));
  // the break itself: flat facets of a few sizes, then roughness at every size below
  const A = C.rough; if (d < 5 * A + 0.05 * L) { let l = 0.45 * L; const lean = Math.min(0.1, 3 * A) * (C.fresh ?? 1); for (let q2 = 0; q2 < 4 && l > 5 * fp; q2++, l *= 0.34) d += smooth(5, 12, l / fp) * facets(x, y, z, l, lean, s + 70 + q2, 0.25); l = 0.2 * Math.min(1, L); let am = 0.5 * A * l ** 0.8; for (let q2 = 0; q2 < 3 && l > 3 * fp; q2++, l *= 0.45, am *= 0.53) d += am * n3(x / l + q2 * 5, y / l, z / l, s + 60 + q2); }
  return far > 0 ? d + (O - d) * far : d * 0.8;
}

/** Joints in space for ground whose shape comes from a map: which block holds the point, how far the nearest joint is (m), and where the point lies in its block (-0.5..0.5 each way). L: block size, m. */
export const CELL = { id: 0, e: 9, a: 0, b: 0, c: 0, near: 0 };
export function jointed(x: number, y: number, z: number, L: number, long: number, way: number, s: number): void {
  const ca = Math.cos(way), sa = Math.sin(way), w = 0.09 * L, q = 0.5 / L, X = x + w * n3(x * q, y * q, z * q, s + 1), Y = y + w * n3(x * q, y * q, z * q, s + 2), c = z / L + 0.09 * n3(x * q, y * q, z * q, s + 3), a = (X * ca + Y * sa) / L, b = (Y * (ca + 0.14 * sa) - X * (sa - 0.14 * ca)) / (L * long);
  const k = stretch(c, s, 0.7), c0 = line(k, s, 0.7), c1 = line(k + 1, s, 0.7), t = hash(k >> (bit(hash(k >> 1, 5, s), 0) < 0.6 ? 1 : 0), 1, s), A = a + bit(t, 0), i = stretch(A, t, 0.7), a0 = line(i, t, 0.7), a1 = line(i + 1, t, 0.7), r = hash(t, bit(hash(i, k, s), 0) < 0.5 ? i : 0, 5), B = b + bit(r, 0), j = stretch(B, r, 0.7), b0 = line(j, r, 0.7), b1 = line(j + 1, r, 0.7);
  const ea = Math.min(A - a0, a1 - A), eb = Math.min(B - b0, b1 - B) * long, ec = Math.min(c - c0, c1 - c); CELL.id = hash3(i, j, k, s + 9); CELL.e = Math.min(ea, eb, ec) * L; CELL.a = (A - a0) / (a1 - a0) - 0.5; CELL.b = (B - b0) / (b1 - b0) - 0.5; CELL.c = (c - c0) / (c1 - c0) - 0.5;
}
