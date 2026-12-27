/** Small true-light scenes for the examples. Real: places, whole brightness, size, tilt, line strengths. Invented: every knot and streak. */
import { ARCSEC2_PER_SR, DEG, RAYLEIGH, SUNLIGHT, WAVES, blackBody, dex, kelvinOf, lines, ofMagnitude, ofSurface, scaled } from '../../src/observe/light';
import { NEBULA_LINES } from '../../src/observe/sky/targets';
import { S10, starlightS10 } from '../../src/observe/sky/night';
import { lightBetween } from '../../src/observe/sky/stars';
import { fromGalactic, toHorizontal, type Place } from '../../src/observe/sky/ephemeris';
import { seedOf } from '../../src/observe/chance';
import type { Glow } from '../../src/observe/expose';

const cell = (seed: number, i: number, j: number) => seedOf(seed, i, j) / 4294967296;
export function noise(seed: number, x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (1 - b) * ((1 - a) * cell(seed, i, j) + a * cell(seed, i + 1, j)) + b * ((1 - a) * cell(seed, i, j + 1) + a * cell(seed, i + 1, j + 1));
}
export function clouds(seed: number, x: number, y: number, n = 5) { let s = 0, k = .5; for (let i = 0; i < n; i++) { s += k * noise(seed + i, x, y); const X = 1.63 * x + 1.17 * y; y = -1.17 * x + 1.63 * y; x = X; k *= .55; } return s / (1 - .55 ** n) * .9; }
type V = readonly [number, number, number];
const vec = (ra: number, dec: number): V => [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];
/** East and north of a place, minutes of arc. */
function flat(ra: number, dec: number) {
  const c = vec(ra, dec), e: V = [-Math.sin(ra * DEG), Math.cos(ra * DEG), 0], n: V = [-Math.sin(dec * DEG) * Math.cos(ra * DEG), -Math.sin(dec * DEG) * Math.sin(ra * DEG), Math.cos(dec * DEG)];
  return (v: V): [number, number] | null => { const z = v[0] * c[0] + v[1] * c[1] + v[2] * c[2]; return z < .5 ? null : [(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]) / z / DEG * 60, (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / z / DEG * 60]; };
}

/** Andromeda: a disc of scale 5.3 kpc and a bulge of 1.0 kpc, tilted 77 degrees, brought to V 3.44; rings of dust are ours. */
export function andromeda(ra: number, dec: number): Glow {
  const at = flat(ra, dec), h = 23.3, re = 4.4, q = Math.cos(77 * DEG) + .03, b = 2 * 2.2 - .33, pa = 38 * DEG, bulge = .27;
  const disc1 = 1 / (2 * Math.PI * h * h * q * 3600);
  let sum = 0; for (let r = .02; r < 80; r += .04) sum += 2 * Math.PI * r * .04 * .8 * Math.exp(-b * ((r / re) ** (1 / 2.2) - 1));
  const one = (v: number, bv: number) => scaled(ofMagnitude(blackBody(kelvinOf(bv)), v), ARCSEC2_PER_SR), sat = [[...at(vec(ra - .011, dec - .404))!, 8.1, .6], [...at(vec(ra - .593, dec + .416))!, 8.1, 3.5]] as const;
  return {
    spectra: [one(3.44, .75), one(3.44, .95)],
    at(v, out) {
      const p = at(v); if (!p) return;
      const [e, n] = p, x = e * Math.sin(pa) + n * Math.cos(pa), y = e * Math.cos(pa) - n * Math.sin(pa), R = Math.hypot(x, y / q), r = Math.hypot(x, y / .8);
      if (R > 200) return;
      const turn = Math.atan2(y / q, x), wave = Math.cos(2 * turn - 3.2 * Math.log(R / 20 + .3) * 2), grain = clouds(5, x / 5, y / q / 5);
      const near = y < 0 ? 1.35 : .7, dust = R > 6 ? Math.exp(-near * .75 * Math.max(0, wave * .8 + grain * 1.6 - .75) * Math.exp(-((R - 48) ** 2) / 1800)) : 1, arms = 1 + .35 * Math.max(-.6, -wave) * Math.min(1, R / 30) * (.6 + .9 * grain);
      out[0] = (1 - bulge) * disc1 * Math.exp(-R / h) * dust * arms; out[1] = bulge / sum / 3600 * Math.exp(-b * ((Math.max(r, .05) / re) ** (1 / 2.2) - 1)) * dust;
      for (const [se, sn, m, w] of sat) { const d = Math.hypot(e - se, n - sn); if (d < 12 * w) out[1]! += dex(-.4 * (m - 3.44)) / (2 * Math.PI * w * w * 3600) * Math.exp(-d / w); }
    },
  };
}
/** Orion: H-beta of the bright middle 1.9e-13 erg a second, cm2 and square arc second before dust (O'Dell and Harris 2010), a quarter of it left, falling to a hundredth at 25'. */
export function orion(ra: number, dec: number): Glow {
  const at = flat(ra, dec), photons = 1.9e-13 / 4 / 4.087e-12 * 1e4 * ARCSEC2_PER_SR, pick = (f: (nm: number) => boolean) => scaled(lines(NEBULA_LINES.filter(l => f(l[0]))), photons);
  return {
    spectra: [pick(nm => nm > 550 || nm < 380), pick(nm => nm >= 380 && nm <= 550), scaled(ofSurface(blackBody(20000), 21.5), 1)],
    at(v, out) {
      const p = at(v); if (!p) return;
      const [e, n] = p, r = Math.hypot(e, n * (n > 0 ? 1.5 : .85)); if (r > 75) return;
      const w = clouds(11, e / 9 + 3, n / 9, 6), f = clouds(23, e / 2.6 + 2 * w, n / 2.6, 6), sweep = Math.atan2(n, e), wing = 1 + .7 * Math.cos(2 * sweep + .5) * Math.min(1, r / 14) * (n < 0 ? 1 : .3);
      const mouth = 1 - .85 * Math.exp(-(((e - 2.6) / 2.3) ** 2) - ((n - 2.2 - .15 * e) / 1.1) ** 2), body = (1 + (r / 2.3) ** 2) ** -.95 * Math.max(.12, wing) * (.25 + 1.6 * f * (.5 + w)) * mouth * Math.max(0, 1 - (r / 75) ** 2);
      out[0] = body; out[1] = body * (.35 + .65 / (1 + (r / 8) ** 2)); out[2] = Math.max(0, w - .3) * 3 * Math.exp(-r / 22);
    },
  };
}
/** The Milky Way's glow without the stars that are drawn: Pioneer 10's measured map, 4 to 10 degrees fine; what is finer is ours and keeps the mean. */
export function milkyWay(faintest: number): Glow {
  const unit = ofSurface(SUNLIGHT, S10), rows = [440, 640].map(c => unit.map((s, i) => s * Math.min(1, Math.max(0, c === 440 ? (640 - WAVES[i]!) / 200 : (WAVES[i]! - 440) / 200)))), g: V[] = [];
  const p = fromGalactic(0, 90), x0 = fromGalactic(0, 0), y0 = fromGalactic(90, 0); for (const q of [x0, y0, p]) g.push(vec(q.raDeg, q.decDeg));
  const taken = new Map<number, number>();
  return {
    spectra: rows, broad: true,
    at(v, out) {
      const [x, y, z] = g.map(a => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) as [number, number, number], l = Math.atan2(y, x) / DEG, b = Math.asin(z) / DEG, [blue, red] = starlightS10(l, b), k = Math.round((l + 180) / 5) * 100 + Math.round((b + 90) / 3);
      let off = taken.get(k); if (off == null) taken.set(k, off = lightBetween(6.5, faintest, l, b));
      const near = Math.exp(-Math.abs(b) / 9), lane = Math.exp(-(((b - 1.5 * Math.sin(l / 14)) / 3.2) ** 2)), t = clouds(31, l / 7, b / 3.2, 7), depth = near * (2.6 * Math.max(0, t - .36) * 1.8 + 1.1 * lane * Math.max(0, clouds(41, l / 11, b / 4, 6) - .28) * 2.6);
      const m = near * .9 * (clouds(51, l / 5, b / 3, 5) - .5), gain = 1 + 1.15 * near;
      out[0] = Math.max(.25 * blue, blue - off) * gain * Math.exp(-1.35 * depth) * (1 + m); out[1] = Math.max(.25 * red, red - 1.2 * off) * gain * Math.exp(-depth) * (1 + m);
    },
  };
}
/** A storm seen from the south: rays of oxygen red over green, `edgeKm` away to the magnetic north at its near side. Strengths straight up in kilorayleighs. */
export function aurora(place: Place, jd: number, o: { edgeKm: number; redKr: number; greenKr: number; northAz: number; seed?: number }): Glow {
  const seed = o.seed ?? 3, R = 6371, unit = RAYLEIGH * 1e3;
  return {
    spectra: [lines([[630, .75 * unit], [636.4, .25 * unit]]), lines([[557.7, unit]]), lines([[391.4, .45 * unit], [427.8, .15 * unit]])], belowAir: true,
    at(v, out) {
      const h = toHorizontal({ raDeg: Math.atan2(v[1], v[0]) / DEG, decDeg: Math.asin(v[2]) / DEG }, place, jd); if (h.altDeg < -1) return;
      const s = Math.sin(h.altDeg * DEG), c = Math.cos(h.altDeg * DEG), a = (h.azDeg - o.northAz) * DEG, loss = Math.exp(-.12 / (Math.max(0, s) + .03));
      for (let k = 95; k < 520; k *= 1.035) {
        const far = Math.sqrt((R * s) ** 2 + 2 * R * k + k * k) - R * s, next = Math.sqrt((R * s) ** 2 + 2 * R * k * 1.035 + (k * 1.035) ** 2) - R * s, ds = next - far, ground = R * Math.atan2(far * c, R + far * s), x = ground * Math.sin(a), y = ground * Math.cos(a) - k * .35;
        const fold = 60 * (noise(seed + 9, x / 260, 1) - .5) + 25 * (noise(seed + 8, x / 70, 4) - .5), d = y - o.edgeKm - fold; if (d < -60) continue;
        const band = 1 / (1 + Math.exp(-d / 14)) * Math.exp(-Math.max(0, d) / 420), rays = .35 + 1.5 * noise(seed, x / 17, 7) ** 2 + .7 * noise(seed + 1, x / 55, 2), arc = Math.exp(-(((d - 15) / 22) ** 2)) + .6 * Math.exp(-(((d - 210) / 40) ** 2)) + .12;
        const red = Math.exp(-(((k - 260) / (k < 260 ? 45 : 95)) ** 2)) / 124, green = k < 112 ? Math.exp(-(((k - 112) / 7) ** 2)) / 34 : Math.exp(-(k - 112) / 28) / 34, violet = Math.exp(-(((k - 230) / 110) ** 2)) / 195;
        out[0]! += o.redKr * red * band * rays * ds * loss; out[1]! += o.greenKr * green * band * arc * rays * ds * loss; out[2]! += .12 * o.redKr * violet * band * rays * rays * ds * loss;
      }
    },
  };
}
/** A far ridge, degrees over the level. */
export const ridge = (seed: number, high: number) => (az: number) => high * (.25 + 1.1 * clouds(seed, az / 16, 0, 6)) * (.7 + .3 * Math.cos((az - 180) * DEG));
