/**
 * What a sheet of a ring shows, by radius, for the height of one star and one height of the eye: scene.RingTab of cloud/ringed-giants. Every number is the mean over its
 * stretch of radius, never a sample, and rows of halves follow, so that a pixel of any width takes the true mean of what it covers: thin gaps neither shimmer nor go.
 */
import { LAM, type Sheet } from './systems';
import { first, laterOrders, TAUS, WS, type Slabs } from './slab';

const L = LAM.length;
/** Light of LAM summed to three channels, each 1 for white, and to the brightness that shaded, rough bodies keep of their colour. */
export interface Sums { channels: readonly (readonly number[])[]; bright: readonly number[]; /** What the channels give for white. */ white: readonly number[] }
/** Real rings are only a few stones thick: they repeat their light less often than a deep layer (OURS). */
export const CROWD = .7;
/** Heights of the eye that tables are made for, as cosines: a fixed ladder, each step 19 %. Straight lines between them are off by .0012 at most. */
export const RUNGS = 33, LOW = .004, rung = (j: number) => LOW * (1 / LOW) ** (j / (RUNGS - 1)), rungOf = (mu: number) => Math.min(Math.max(Math.log(mu / LOW) / Math.log(1 / LOW), 0), 1) * (RUNGS - 1);

/** The sheet's spectra summed, and its places on the axes of the slab's table; made once. */
export interface Ready { sheet: Sheet; across: number; big: Float64Array; lay: Int32Array; layF: Float64Array; hue: Int32Array; hueF: Float64Array }
export function ready(sheet: Sheet, sums: Sums, across: number): Ready {
  const n = sheet.tau.length, big = new Float64Array(3 * n), lay = new Int32Array(n), layF = new Float64Array(n), hue = new Int32Array(n * L), hueF = new Float64Array(n * L), lt = TAUS.map(Math.log);
  if (n % across) throw new RangeError(`${n} radii do not go into ${across}`);
  for (let i = 0; i < n; i++) {
    const t = Math.min(Math.max(Math.log(Math.max(sheet.tau[i]!, 1e-9)), lt[0]!), lt[lt.length - 1]!); let k = 0;
    while (k < lt.length - 2 && lt[k + 1]! <= t) k++;
    lay[i] = k; layF[i] = (t - lt[k]!) / (lt[k + 1]! - lt[k]!);
    for (let l = 0; l < L; l++) {
      const w = Math.min(Math.max(sheet.w[i * L + l]!, 0), WS[WS.length - 1]!); let m = 0;
      while (m < WS.length - 2 && WS[m + 1]! <= w) m++;
      hue[i * L + l] = m; hueF[i * L + l] = (w - WS[m]!) / (WS[m + 1]! - WS[m]!);
      for (let c = 0; c < 3; c++) big[3 * i + c]! += sums.channels[c]![l]! * sheet.w[i * L + l]!;
    }
  }
  return { sheet, across, big, lay, layF, hue, hueF };
}
/** Numbers for each stretch: what passes; light of the stones once scattered, three; of the dust; light scattered on, three. */
export const LOOK = 8;
/** Adds the rows of halves behind a row of `across` stretches of `k` numbers: 2 x across in all, the last left empty. */
export function halves(row: Float32Array<ArrayBuffer>, across: number, k: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(2 * across * k); out.set(row);
  for (let from = 0, n = across, to = across; n > 1; from = to, to += n / 2, n /= 2) for (let i = 0; i < n / 2; i++) for (let c = 0; c < k; c++) out[(to + i) * k + c] = .5 * (out[(from + 2 * i) * k + c]! + out[(from + 2 * i + 1) * k + c]!);
  return out;
}
/** For the eye at cosine mu, on the star's side (face 0) or the other. */
export function look(r: Ready, sums: Sums, slabs: Slabs, mu0: number, mu: number, face: 0 | 1): Float32Array<ArrayBuffer> {
  const { sheet: S, across, big, lay, layF, hue, hueF } = r, n = S.tau.length, each = n / across, out = new Float32Array(across * LOOK), later = laterOrders(slabs, mu, face), W = WS.length;
  const m0 = Math.sqrt(mu0 * mu0 + S.thick ** 2), m = Math.sqrt(mu * mu + S.thick ** 2), a = new Float64Array(LOOK);
  const [r_, g_, b_] = sums.channels as [number[], number[], number[]];
  for (let q = 0; q < across; q++) {
    a.fill(0);
    for (let i = q * each; i < (q + 1) * each; i++) {
      const t = S.tau[i]!, g = first(t, m0, m, face === 0), d = S.dust[i]!, thin = Math.min(t / TAUS[0], 1) ** 2, k = lay[i]! * W, f = layF[i]!;
      a[0]! += Math.exp(-t / m);
      const s = g * (1 - d) / 4; a[1]! += big[3 * i]! * s; a[2]! += big[3 * i + 1]! * s; a[3]! += big[3 * i + 2]! * s;
      a[4]! += g * d / 4;
      let R = 0, G = 0, B = 0, Y = 0;
      for (let l = 0; l < L; l++) {
        const h = hue[i * L + l]!, e = hueF[i * L + l]!, v = thin * ((later[k + h]! * (1 - f) + later[k + W + h]! * f) * (1 - e) + (later[k + h + 1]! * (1 - f) + later[k + W + h + 1]! * f) * e);
        R += v * r_[l]!; G += v * g_[l]!; B += v * b_[l]!; Y += v * sums.bright[l]!;
      }
      // Shaded, rough bodies repeat their colour less than smooth grains.
      a[5]! += CROWD * (.6 * R + .4 * Y * sums.white[0]!); a[6]! += CROWD * (.6 * G + .4 * Y * sums.white[1]!); a[7]! += CROWD * (.6 * B + .4 * Y * sums.white[2]!);
    }
    for (let c = 0; c < LOOK; c++) out[q * LOOK + c] = a[c]! / each;
  }
  return halves(out, across, LOOK);
}
/** What the star's side does not depend on: light the ring sends back of an even glow, three, and how its clumps lean; then what passes toward each of four suns. */
export const COMMON = 8;
export function common(r: Ready, mu0s: readonly number[]): Float32Array<ArrayBuffer> {
  const { sheet: S, across, big } = r, each = S.tau.length / across, out = new Float32Array(across * COMMON), m = mu0s.map(x => Math.sqrt(x * x + S.thick ** 2));
  for (let q = 0; q < across; q++) for (let i = q * each; i < (q + 1) * each; i++) {
    const t = S.tau[i]!, k = -Math.expm1(-2 * t) / each; for (let c = 0; c < 3; c++) out[q * COMMON + c]! += big[3 * i + c]! * k;
    out[q * COMMON + 3]! += (S.wake?.[i] ?? 0) / each; for (let s = 0; s < 4; s++) out[q * COMMON + 4 + s]! += (s < m.length ? Math.exp(-t / m[s]!) : 1) / each;
  }
  return halves(out, across, COMMON);
}

export function ringLevels(row: Float32Array, across: number): Float32Array {
  return row.subarray(-2 * across * LOOK);
}
