/**
 * The picture a sensor would write: every pixel's electrons, one exposure or many, from true light. Each pixel's chance belongs to
 * its own place on the sensor, so any part of the picture can be made alone and is the same as in the whole.
 */
import { DEG, SUNLIGHT, blackBody, clamp, dex, kelvinOf, ofMagnitude, type Spectrum } from './light';
import { airMass, transmission, usualSeeing } from './sky/air';
import { answer, darkRate, pixelArcsec, type Gear } from './gear';
import { electrons, gainOf, pixelSr, type Exposure } from './measure';
import { FINE, spreadOf, type Spread } from './spread';
import { Chance, seedOf } from './chance';
import { fromHorizontal, sidereal, toHorizontal, type Equatorial, type Horizontal, type Place } from './sky/ephemeris';
import { veiled, type Night } from './sky/night';
import type { Star } from './sky/stars';

/** Something soft: a few spectra (a steradian, above the air), and how much of each a direction holds. */
export interface Glow { spectra: readonly Spectrum[]; /** Direction as a unit vector of the equator of date; writes one number a spectrum. */ at(v: readonly [number, number, number], out: Float64Array): void; /** Already as seen from the ground. */ belowAir?: true; /** Spread over much of the sky: loses less to scattering. */ broad?: true }
export interface View {
  gear: Gear; exposure: Exposure; night: Night; place: Place;
  /** Start of the first exposure. */ jd: number;
  /** Middle of the picture at the start: among the stars of date, or on the sky of the place. */
  aim: Equatorial | Horizontal;
  /** Turn of the camera from upright, degrees. */ rollDeg?: number;
  stars: readonly Star[]; glows?: readonly Glow[];
  /** Height of the land's edge by azimuth, degrees; only for a still camera. */
  horizon?: (azDeg: number) => number;
  seeing?: number; airC?: number; seed?: number;
  /** Part of the sensor to make. */ crop?: { x: number; y: number; width: number; height: number };
}
export interface Raw {
  width: number; height: number; x0: number; y0: number; gear: Gear; exposure: Exposure;
  /** Mean of the numbers written, over all exposures. */ steps: Float32Array;
  /** Electrons a second a pixel of plain sky in the middle, by colour. */ sky: number[]; spread: Spread; full: number; stars: number;
}
type V3 = [number, number, number];
const vector = (q: Equatorial): V3 => { const d = q.decDeg * DEG, a = q.raDeg * DEG; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
const SKY_TURN = 360.98564736629 / 86400 * DEG;
/** The camera's right, down and ahead, in the frame of the equator. North or the zenith is up. */
export function axes(v: Pick<View, 'aim' | 'place' | 'jd' | 'rollDeg'>): [V3, V3, V3] {
  const ahead = vector('altDeg' in v.aim ? fromHorizontal(v.aim, v.place, v.jd) : v.aim);
  const top = 'altDeg' in v.aim ? vector({ raDeg: sidereal(v.jd) + v.place.lonDeg, decDeg: v.place.latDeg }) : [0, 0, 1] as V3;
  const right = unit(cross(ahead, top)), down = cross(ahead, right), c = Math.cos((v.rollDeg ?? 0) * DEG), s = Math.sin((v.rollDeg ?? 0) * DEG);
  return [right.map((x, i) => c * x + s * down[i]!) as V3, down.map((x, i) => c * x - s * right[i]!) as V3, ahead];
}
/** Light lost away from the middle: cos^4 and the lens's own dark corners. */
export function falloff(g: Gear, x: number, y: number) {
  const s = g.sensor, r = Math.hypot(x - s.width / 2, y - s.height / 2) * s.pixelUm * 1e-6, corner = Math.hypot(s.width, s.height) / 2 * s.pixelUm * 1e-6, c = 1 / (1 + (r / g.optics.focalM) ** 2);
  return c * c * dex(-.30103 * (g.optics.cornerStops ?? 0) * (r / corner) ** 3);
}

/** Electrons a second due in each pixel, before the lens's dark corners: the picture without chance. */
export interface Gathered { width: number; height: number; x0: number; y0: number; rate: Float32Array; sky: number[]; spread: Spread; stars: number; hidden: Uint8Array | null }
export function gather(v: View): Gathered {
  const { gear: g, exposure: e } = v, s = g.sensor, crop = v.crop ?? { x: 0, y: 0, width: s.width, height: s.height }, { width: w, height: h } = crop;
  const [right, down, ahead] = axes(v), f = g.optics.focalM / (s.pixelUm * 1e-6), colours = s.qe.length, sr = pixelSr(g);
  const colourAt = (x: number, y: number) => colours === 1 ? 0 : (x & 1) + (y & 1);
  const still = g.mount.kind === 'fixed', space = g.mount.kind === 'space';
  const direction = (x: number, y: number): V3 => { const a = (x + .5 - s.width / 2) / f, b = (y + .5 - s.height / 2) / f; return unit([0, 1, 2].map(i => ahead[i]! + a * right[i]! + b * down[i]!) as V3); };
  const horizontal = (d: V3) => toHorizontal({ raDeg: Math.atan2(d[1], d[0]) / DEG, decDeg: Math.asin(clamp(d[2], -1, 1)) / DEG }, v.place, v.jd);
  const rate = new Float32Array(w * h);

  // Smooth sky and soft things. The sky is worked out on a coarse grid and drawn between; soft things pixel by pixel.
  const grid = Math.max(8, Math.round(Math.max(w, h) / 60)), gw = Math.ceil(w / grid) + 1, gh = Math.ceil(h / grid) + 1, sky = new Float64Array(gw * gh * colours), glows = v.glows ?? [], count = glows.reduce((n, q) => n + q.spectra.length, 0), glowRate = new Float64Array(gw * gh * count * colours);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const at = horizontal(direction(crop.x + i * grid, crop.y + j * grid)), k = j * gw + i, over = space ? at : { altDeg: Math.max(.3, at.altDeg), azDeg: at.azDeg };
    electrons(g, space ? v.night.toward({ altDeg: 90, azDeg: 0 }).zodiacal : v.night.toward(over).all).forEach((r, c) => { sky[k * colours + c] = r * sr; });
    const pass = space ? v.night.depths.all.map(() => 1) : transmission(v.night.depths, airMass(over.altDeg));
    const wide = space ? pass : veiled(v.night.depths, airMass(over.altDeg));
    let n = 0;
    for (const glow of glows) for (const spec of glow.spectra) { electrons(g, glow.belowAir ? spec : spec.map((x, q) => x * (glow.broad ? wide : pass)[q]!)).forEach((r, c) => { glowRate[(k * count + n) * colours + c] = r * sr; }); n++; }
  }
  // Land: a tenth of what falls on it comes back.
  const land = v.horizon && still && !space ? (() => {
    const sum = new Float64Array(79); let all = 0;
    for (let a = 10; a < 90; a += 20) for (let z = 0; z < 360; z += 45) { const k = Math.sin(a * DEG) * Math.cos(a * DEG), L = v.night.toward({ altDeg: a, azDeg: z }).all; all += k; for (let q = 0; q < sum.length; q++) sum[q]! += k * L[q]!; }
    const m = v.night.moon, beam = m.altDeg > 0 ? ofMagnitude(SUNLIGHT, -12.74 + .026 * Math.abs(m.phaseDeg) + 4e-9 * m.phaseDeg ** 4) : null, through = beam && transmission(v.night.depths, airMass(m.altDeg));
    return electrons(g, sum.map((x, q) => .1 * (x / all + (beam ? beam[q]! * through![q]! * Math.sin(m.altDeg * DEG) / Math.PI : 0)))).map(r => r * sr);
  })() : null;
  const out = new Float64Array(8), sample = (a: Float64Array, stride: number, n: number, x: number, y: number) => {
    const i = Math.min(gw - 2, Math.floor(x / grid)), j = Math.min(gh - 2, Math.floor(y / grid)), u = x / grid - i, t = y / grid - j, k = (j * gw + i) * stride + n, d = gw * stride;
    return (1 - t) * ((1 - u) * a[k]! + u * a[k + stride]!) + t * ((1 - u) * a[k + d]! + u * a[k + d + stride]!);
  };
  const hidden = land ? new Uint8Array(w * h) : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = colourAt(crop.x + x, crop.y + y), k = y * w + x;
    let r = sample(sky, colours, c, x, y);
    if (land || glows.length) {
      const d = direction(crop.x + x, crop.y + y);
      if (land) { const a = horizontal(d); if (a.altDeg < v.horizon!(a.azDeg)) { hidden![k] = 1; rate[k] = land[c]!; continue; } }
      let n = 0;
      for (const glow of glows) { out.fill(0); glow.at(d, out); for (let q = 0; q < glow.spectra.length; q++, n++) if (out[q]) r += out[q]! * sample(glowRate, count * colours, n * colours + c, x, y); }
    }
    rate[k] = r;
  }

  // Stars, each drawn along its way over the sensor.
  const middle = horizontal(ahead), mass = space ? 0 : airMass(middle.altDeg), seeing = space ? 0 : v.seeing ?? usualSeeing(v.place.heightM);
  const mean = answer(g).reduce((a, b) => a.map((x, i) => x + b[i]!)).map((x, i) => x * SUNLIGHT[i]!), spread = spreadOf({ gear: g, weight: mean, seeing, airMass: Math.max(1, mass), size: 128 });
  // Electrons a second by colour of star and air mass.
  const table = new Map<number, number[]>(), light = (bv: number, m: number) => {
    const b = Math.round(clamp(bv, -.3, 2) * 10), a = space ? 0 : Math.round(Math.min(12, m) * 8), key = b * 1000 + a;
    let r = table.get(key);
    if (!r) { const pass = space ? null : transmission(v.night.depths, a / 8); table.set(key, r = electrons(g, ofMagnitude(blackBody(kelvinOf(b / 10)), 0).map((x, i) => pass ? x * pass[i]! : x))); }
    return r;
  };
  const turnBy = still ? SKY_TURN * e.seconds : 0, drift = (g.mount.driftArcsecPerMin ?? 0) / 60 * e.seconds / pixelArcsec(g);
  let drawn = 0;
  for (const star of v.stars) {
    const p = vector(star), z = dot(p, ahead);
    if (z < .05) continue;
    const place0 = (turn: number): [number, number] | null => {
      const c = Math.cos(turn), q = Math.sin(turn), d: V3 = [p[0] * c + p[1] * q, p[1] * c - p[0] * q, p[2]], z = dot(d, ahead);
      return z < .05 ? null : [dot(d, right) / z * f + s.width / 2 - .5 - crop.x, dot(d, down) / z * f + s.height / 2 - .5 - crop.y];
    };
    const a = place0(0), b = place0(turnBy);
    if (!a || !b) continue;
    b[0] += drift;
    if (Math.max(a[0], b[0]) < -60 || Math.max(a[1], b[1]) < -60 || Math.min(a[0], b[0]) > w + 60 || Math.min(a[1], b[1]) > h + 60) continue;
    const alt = horizontal(p);
    if (!space && alt.altDeg < 0) continue;
    const k = dex(-.4 * star.v) * falloff(g, a[0] + crop.x, a[1] + crop.y), by = light(star.bv, airMass(alt.altDeg)), most = Math.max(...by) * k, parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
    // Out to where a pixel gets under a twentieth of an electron, or a fiftieth of the sky.
    const least = Math.max(.05 / e.seconds / Math.sqrt(e.count), .02 * Math.max(...Array.from(sky.subarray(0, colours)))), reach = (() => { let r = 2; while (r < Math.min(60, spread.radius) && most * Math.max(spread.at(r, 0, 0, 0), spread.at(0, r, 0, 0), spread.at(Math.round(r * .7), Math.round(r * .7), 0, 0)) > least) r++; return r; })();
    drawn++;
    for (let i = 0; i < parts; i++) {
      const at = parts === 1 ? a : place0(turnBy * (i + .5) / parts) ?? a, px = at[0] + (parts === 1 ? 0 : drift * (i + .5) / parts), X = Math.floor(px * FINE + .5), Y = Math.floor(at[1] * FINE + .5), x0 = Math.floor(X / FINE), y0 = Math.floor(Y / FINE), fx = X - x0 * FINE, fy = Y - y0 * FINE;
      for (let y = Math.max(0, y0 - reach); y <= Math.min(h - 1, y0 + reach); y++) for (let x = Math.max(0, x0 - reach); x <= Math.min(w - 1, x0 + reach); x++) {
        if (hidden?.[y * w + x]) continue;
        rate[y * w + x]! += by[colourAt(crop.x + x, crop.y + y)]! * k / falloff(g, x + crop.x, y + crop.y) * spread.at(x - x0, y - y0, fx, fy) / parts;
      }
    }
  }

  const centre = electrons(g, v.night.toward({ altDeg: Math.max(1, middle.altDeg), azDeg: middle.azDeg }).all).map(r => r * sr);
  return { width: w, height: h, x0: crop.x, y0: crop.y, rate, sky: centre, spread, stars: drawn, hidden };
}
export function expose(v: View): Raw {
  const got = gather(v), { rate, width: w, height: h } = got, crop = { x: got.x0, y: got.y0 }, { gear: g, exposure: e } = v, s = g.sensor;
  // The sensor.
  const gain = gainOf(g, e), dark = darkRate(s, v.airC ?? 10), top = Math.min(gain.fullE, (2 ** s.bits - 1 - s.offset) * gain.ePerStep), steps = new Float32Array(w * h), seed = v.seed ?? 1, uneven = s.uneven ?? 0, most = 2 ** s.bits - 1;
  let full = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x + crop.x, Y = y + crop.y, key = seedOf(seed, X, Y), fixed = 1 + uneven * new Chance(seedOf(77, X, Y)).normal(), due = (rate[y * w + x]! * falloff(g, X, Y) * fixed + dark) * e.seconds;
    let sum = 0;
    if (e.count <= 8 || due > .7 * top) for (let i = 0; i < Math.min(e.count, 64); i++) {
      const c = new Chance(seedOf(key, i)), n = Math.min(top, c.poisson(due));
      if (n >= top) full++;
      sum += clamp(Math.floor((n + gain.readE * c.normal()) / gain.ePerStep + s.offset + .5), 0, most) / Math.min(e.count, 64);
    } else { // Many exposures at once: counts add up to one count; noise of reading and of rounding by their squares.
      const c = new Chance(key);
      sum = (c.poisson(due * e.count) / e.count + Math.sqrt((gain.readE ** 2 + gain.ePerStep ** 2 / 12) / e.count) * c.normal()) / gain.ePerStep + s.offset;
    }
    steps[y * w + x] = sum;
  }
  return { width: w, height: h, x0: crop.x, y0: crop.y, gear: g, exposure: e, steps, sky: got.sky, spread: got.spread, full, stars: got.stars };
}
