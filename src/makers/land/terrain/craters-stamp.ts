import { atan2, cos, exp, hypot, log, log2, pow, sin, two } from '../../../core/math/det';
import { dot, hash4, len, mix, noise, sat, shown, smooth } from './noise';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { REACH, density, shape, type Crater, type CraterLaw } from './craters-law';

const REACH_INV3 = 1 / (REACH * REACH * REACH);

const bite = (n: number) => {
  const q = Math.sqrt(n * n + 0.03);
  return 0.45 - 0.9 * q / (0.45 + 0.5 * q) * 0.95;
};

export interface CraterGround {
  h: number;
  n1: number;
  fresh: number;
  rubble?: number;
  blocks?: { lastN1: number; soilM: number };
  creeps?: boolean;
  bared?: number;
  heightAlone?: boolean;
  cover: number[];
}

const RIM_DETAIL_TO = 2.4;
// source: OURS, brighten below summed over all its ways out, in areas of the bowl: 2.16 to 2.24, whatever its noise spreads by
const HALO = 2.2;
// source: OURS, the same of `patch`
const HALO_SOFT = 1.77;
export const spotReach = (R: number, texel: number) => hypot(1.5 * R, 1.2 * texel);

// source: spotReach, when texel <= R the spot is inside the bowl's reach (hypot(1.5, 1.2) < REACH)
export function impactReachM(radiusM: number, texelM: number): number {
  const rim = REACH * radiusM;
  return texelM <= radiusM ? rim : Math.max(rim, spotReach(radiusM, texelM));
}

// source: OURS, the bright soil that a young crater throws round it reaches three times as far as its bowl, and is seen from as much further off.
function brighten(k: Crater, lit: number, r: number, ca: number, sa: number, w: number, g: CraterGround): void {
  if (w <= 0) return;
  const I = k.id | 0;
  if (g.bared !== undefined) { g.fresh += w * lit * patch(k, r, ca, sa); return; }
  const ray = 0.5 + 0.5 * noise(ca * 6, sa * 6, k.ph + r * 0.25, I) + 0.2 * noise(ca * 17, sa * 17, k.ph + r * 0.6, I + 20);
  g.fresh += w * lit
    * (r < 1 ? 1 : mix(1, mix(0.25, 1, smooth(0.35, 0.8, ray)), smooth(1, 1.7, r)) * pow(r, -2.2) * (1 - smooth(2.2, REACH, r)));
}

// source: LROC NAC M139802338L, calibrated: young small craters lie in a soft brightness that fades outward without an edge and has no pattern of its own; one in some tens, the youngest, sends out uneven streaks
function patch(k: Crater, r: number, ca: number, sa: number): number {
  const q = r / 1.15, fades = (1 - smooth(1.8, REACH, r)) / (1 + q * q * q * q), I = k.id | 0, out = smooth(0.4, 1.5, r);
  if (out <= 0) return fades;
  const aside = 1 + 0.25 * out * noise(ca * 0.9, sa * 0.9, k.ph, I + 26);
  if (!k.streaks) return fades * aside;
  const far = r * (1 + 0.5 * noise(ca * 3.1, sa * 3.1, k.ph, I + 29)), ray = noise(ca * 2.1, sa * 2.1, k.ph + 0.3 * r, I + 27) + 0.6 * noise(ca * 6, sa * 6, k.ph + 0.9 * r, I + 28);
  return fades * mix(1, 0.6 + 1.2 * smooth(0, 1.2, ray) * (1 - smooth(1.4, 2.8, far)), out);
}

const footMean = (k: Crater) => 0.6 * k.complex + 0.12 * smooth(130, 230, k.size);
export function footOf(k: Crater, along: Vector3, radiusOf = len): number {
  const foot = footMean(k);
  const a = craterAngle(k, along, radiusOf), x = cos(a), y = sin(a);
  return (foot < 0.3 ? foot : winding(k, foot, x, y)) * bentBy(k, foot, x, y, k.complex * (1 - k.fill) * (1 - 0.75 * smooth(130, 230, k.size)));
}

function bentBy(k: Crater, r: number, ca: number, sa: number, bitten: number): number {
  const bends = (1 - smooth(1.15, 1.7, r)) * smooth(0.25, 0.7, r), I = k.id | 0;
  if (bends <= 0) return 1;
  let bend = 0.03 * noise(ca * 1.1, sa * 1.1, k.ph, I) + 0.02 * noise(ca * 2.6, sa * 2.6, k.ph, I + 1);
  bitten *= smooth(0.65, 0.95, r);
  if (bitten > 0) bend += bitten * (0.05 * bite(noise(ca * 5, sa * 5, k.ph, I + 2)) + 0.022 * bite(noise(ca * 12, sa * 12, k.ph, I + 3)));
  return 1 + bend * bends;
}

function winding(k: Crater, foot: number, x: number, y: number): number {
  const I = k.id | 0;
  // source: ESTIMATE after LROC NAC M139802338L, some tens of metres to and fro over some hundreds, and more over some kilometres
  return foot * (1 + 0.02 * noise(x * 4, y * 4, k.ph, I + 62) + 0.008 * noise(x * 19, y * 19, k.ph, I + 63) + 0.003 * noise(x * 71, y * 71, k.ph, I + 64));
}

function lay(k: Crater, r: number, z: number, w: number, g: CraterGround): void {
  const worn = sat((1 - k.left) * 1.25), sr = r / 0.8, s = sr * sr;
  const old = worn > 0 ? -(1 - s) * exp(-s) * k.depth * (1 - 0.35 * k.complex) : 0;
  g.h += w * k.left * (z * (1 - worn) + old * worn);
}

// source: OURS, a bowl is one hollow and no wave, so two texels show it: on a plain most craters are the smallest that are seen
const BOWL_TEXELS = 1.4;
export const leastBowlRadiusM = (texelM: number) => BOWL_TEXELS * texelM / 2;
export const bowlWeight = (radiusM: number, texelM: number) => smooth(BOWL_TEXELS, 2.8, 2 * radiusM / texelM);
const LIT = 0.02, WALL_LEFT = 0.3, WALL_DEPTH_M = 40, CREST = 0.07;
export const blocksRemain = (n1: number, lastN1: number) => n1 <= 9 * lastN1;

export function showsStamp(k: Crater, texelM: number, heightAlone: boolean) {
  return bowlWeight(k.R, texelM) > 0 || !heightAlone && (k.dug > LIT || k.left > WALL_LEFT && k.depth > WALL_DEPTH_M);
}

export function stampDetailed(
  k: Crater,
  d: number,
  along: Vector3,
  texel: number,
  g: CraterGround,
  base: number,
  radiusOf = len,
): void {
  let r = d / k.R;
  const airless = g.bared !== undefined, near = airless ? smooth(1, 0.4, texel / k.R) : 1, wide = near < 1 ? spotReach(k.R, texel) / k.R : 0;
  if (r >= REACH && r >= wide) return;
  let stands = 1 - smooth(0.92, 1.08, k.n1 / base);
  for (let i = 0; i < g.cover.length && stands > 0; i += 2) if (g.cover[i + 1]! < k.n1) stands *= 1 - g.cover[i]!;
  if (stands <= 0) return;
  // source: OURS, what is narrower than a texel lights as much ground as it covers: the soft spot holds .3 of the square about it
  const spot = r < wide ? (1 - near) * smooth(wide, 0, r) / (0.3 * wide * wide) : 0;
  const lit = g.heightAlone ? 0 : airless ? k.dug : k.fresh, w = r < REACH ? stands * (airless ? bowlWeight(k.R, texel) : shown(k.R * 2, texel)) : 0, basin = smooth(300, 500, k.size);
  // source: OURS, beyond the rim nothing asks for the foot; the rim bends by less than three tenths
  const inside = r < 1.3 || spot > 0, told = w > 0 && (r < RIM_DETAIL_TO || k.sheets > 0 || basin > 0 || k.fill > 0);
  const turned = told || inside || lit > LIT && r < REACH, a = turned ? craterAngle(k, along, radiusOf) : 0, ca = turned ? cos(a) : 1, sa = turned ? sin(a) : 0;
  const mean = inside ? footMean(k) : 0;
  const floor = mean < 0.3 ? mean : mix(winding(k, mean, ca, sa), mean, smooth(0.03, 0.15, r - mean));
  const at = airless && inside && near > 0 ? r / bentBy(k, r, ca, sa, k.complex * (1 - k.fill) * (1 - 0.75 * smooth(130, 230, k.size))) : r, edge = Math.max(0.006, texel / k.R);
  const climbs = mean < 0.3 ? 1 : smooth(floor - edge, floor + edge, at);
  if (lit > LIT) {
    // source: LROC WAC_EMP_643NM, calibrated, what the floors of Menelaus and Proclus have over the highland is some two fifths of what their walls have: melt lies on them, not what was thrown
    if (r < REACH) brighten(k, lit, r, ca, sa, (airless ? mix(0.4, 1, climbs) : 1) * stands * (airless ? near : shown(k.R * 4 * REACH, texel)), g);
    g.fresh += stands * lit * (airless ? HALO_SOFT : HALO) * spot;
  }
  if (airless && !g.heightAlone && k.left > WALL_LEFT && inside) {
    // source: ESTIMATE, as it nears the slope at which broken rock lies, soil slides off faster than it ripens, where the crater is deep enough to have rock in its wall
    const steep = k.wall * smooth(mix(0.1, 0.4, k.complex), mix(0.5, 0.75, k.complex), 1.6 * k.depth * k.left / ((1 - floor) * k.R)) * smooth(WALL_DEPTH_M, 200, k.depth);
    if (steep > 0) {
      const bowl = 1 - sat(floor / 0.3);
      // source: LROC NAC M139802338L and WAC_EMP_643NM, the ground turns brighter at the foot of Menelaus and goes on to do so up its wall, a fifth at the foot and two fifths above. A simple bowl is steep near its rim and flat in its middle
      const ring = near * mix(climbs * mix(0.6, 1, smooth(floor, 0.5 * (1 + floor), at)), smooth(0.25, 0.7, at), bowl) * smooth(1.04, 0.96, at);
      g.bared! += (1 - g.bared!) * stands * steep * Math.min(1, ring * (1 + 0.12 * noise(ca * 1.7, sa * 1.7, k.ph, (k.id | 0) + 60)) + (0.87 - 0.1 * bowl) * (1 - floor * floor) * spot);
    }
  }
  if (airless && !g.heightAlone && k.complex > 0 && k.left > WALL_LEFT && inside && near > 0) {
    // source: LROC WAC_EMP_643NM, calibrated, 3.8 km a pixel: round eleven old craters of 44 to 188 km, Petavius to Sacrobosco, the ground at the top of the wall is on average .08 brighter than that about them, in patches that spread by .1; ESTIMATE that the scarp there stays too steep for soil however worn the rest is
    const crest = near * smooth(0.78 - edge, 0.92, at) * smooth(1.06 + edge, 0.97, at) * 0.18 / (0.18 + edge);
    if (crest > 0) {
      const patchy = noise(ca * 1.4, sa * 1.4, k.ph, (k.id | 0) + 65) + 0.7 * noise(ca * 3.7, sa * 3.7, k.ph, (k.id | 0) + 66) + 0.5 * shown(k.R / 11, texel) * noise(ca * 11, sa * 11, k.ph, (k.id | 0) + 67);
      g.bared! += (1 - g.bared!) * stands * k.complex * crest * smooth(WALL_LEFT, 0.6, k.left) * Math.min(0.5, k.wall + CREST * Math.max(0, 1 + 1.6 * patchy));
    }
  }
  if (w <= 0) return;
  if (!told) { lay(k, r, k.rim * (1 / (r * r * r) - REACH_INV3) / (1 - REACH_INV3), w, g); return; }
  const f = k.left, D = k.depth, H = k.rim, cx = k.complex, I = k.id | 0;
  const roundM = g.creeps ? k.roundM : 0;
  const det = shown(k.R * 0.12, Math.max(texel, 0.5 * roundM)) * (1 - k.fill);
  const big = smooth(130, 230, k.size);
  r /= bentBy(k, r, ca, sa, cx * det * (1 - 0.75 * big));
  let massif = 0;
  // source: ESTIMATE after the mountains round Imbrium, parts of the ring of a basin stand in blocks some 20 to 100 km wide that are about as high as the ring, with gaps down to the plain between them; elsewhere it is one wall, and lava meets that in a smooth shore
  if (basin > 0 && r > 0.6 && r < 1.9) {
    const broken = smooth(0.1, 0.6, noise(ca * 1.9, sa * 1.9, k.ph, I + 49));
    if (broken > 0) for (let n = 5, q = 0; q < 4; q++, n *= 2.3) {
      const weight = shown(6.3 * k.R / n, 2 * texel);
      if (weight === 0) break;
      massif += broken * weight * pow(0.42, q) * noise(r * ca * n, r * sa * n, k.ph, I + 50 + q);
    }
  }
  let z: number;
  if (r < 1) {
    const t = r <= floor ? 0 : (r - floor) / (1 - floor);
    let wall = cx > 0 ? mix(t * t, 0.72 * t + 0.28 * t * t * t, cx) : t * t;
    if (cx > 0.02 && t > 0 && det > 0) {
      const u = t + 0.1 * noise(ca * 3.2, sa * 3.2, t * 1.6 + k.ph, I + 5)
        + 0.045 * noise(ca * 9, sa * 9, t * 3 + k.ph, I + 6);
      // source: LROC NAC M139802338L, the lowest part of the wall of Menelaus is one even slope: what slid down lies over the first step
      const n = 4, v = Math.max(u, 0) * n, i = Math.floor(v), frac = v - i;
      // source: ESTIMATE, a bench that falls a little and below it a slope of some 39 degrees, about as steep as broken rock lies
      const step = (i + (frac < 0.3 ? 0.1 * frac : 0.03 + 0.97 * smooth(0.3, 1, frac))) / n;
      // source: OURS, each terrace is as strong as it is, and passes into the next with its step: a jump between them stood as a wall round the crater
      const strong = (q: number) => sat(0.75 + 0.5 * noise(ca * 2.5, sa * 2.5, q * 3.7 + k.ph, I + 7)), passes = smooth(0.3, 1, frac);
      const there = passes > 0 ? mix(strong(i), strong(i + 1), passes) : strong(i);
      // source: ESTIMATE, broken rock lies no steeper than some 40 degrees: where the wall is nearly as steep already there is no room for steps, which are, as they wind, up to 3.3 times as steep as it
      const room = sat((0.85 * (1 - floor) * k.R / D - 1) / 2.3);
      wall = mix(wall, Math.min(step, 1), cx * there * room * 0.85 * (1 - big) * det * smooth(0.15, 0.45, t) * smooth(1, 0.9, t));
    }
    z = H - D + D * wall;
    if (roundM > 0 && t > 0 && texel < 130) {
      // source: LROC NAC M139802338L, the soil on the wall of Menelaus lies in low folds, longer down the slope than across it; ESTIMATE of how high, for calibrated the wall is even to some hundredths, and that none is wider than a tenth of its bowl
      const steep = smooth(0, 0.15, t) * smooth(1, 0.9, t) * Math.min(1, 2 * D / k.R);
      for (let wave = Math.min(400, 0.1 * k.R), q = 0; wave > 2 * texel && q < 5; wave /= 3, q++) z += steep * shown(wave, texel) * 0.008 * wave * noise(ca * k.R * r / wave, sa * k.R * r / wave, r * k.R / (2.5 * wave) + k.ph, I + 40 + q);
    }
    if (big > 0 && det > 0 && t > 0) {
      z += D * 0.1 * big * det * smooth(0, 0.2, t) * smooth(1.02, 0.85, t)
        * (noise(r * ca * 7, r * sa * 7, k.ph, I + 21) + 0.5 * noise(r * ca * 17, r * sa * 17, k.ph, I + 22));
    }
    if (cx > 0.02 && (det > 0 || shown(k.R * 0.3, texel) > 0)) {
      const X = r * ca, Y = r * sa, on = cx * shown(k.R * 0.3, texel) * (1 - k.fill);
      const rough = 0.5 + 0.5 * noise(X * 9, Y * 9, k.ph, I + 8) * det;
      const ringArg = (r - 0.5 - 0.05 * noise(ca * 2, sa * 2, k.ph, I + 9)) / 0.075;
      const ring = exp(-(ringArg * ringArg))
        * sat(0.6 + 0.7 * noise(ca * 6, sa * 6, k.ph, I + 10));
      let pk = 0;
      for (let q = 0; q < 5; q++) {
        const h = hash4(q, 1, 2, I);
        const px = ((h & 255) / 255 - 0.5) * 0.26;
        const py = (((h >>> 8) & 255) / 255 - 0.5) * 0.26;
        const w2 = 0.055 + 0.05 * ((h >>> 16) & 255) / 255;
        const dxp = X - px, dyp = Y - py;
        const dist = Math.sqrt(dxp * dxp + dyp * dyp) / w2;
        if (dist < 2.4) pk = Math.max(pk, pow(1 - dist / 2.4, 1.25) * (q !== 0 ? 0.45 + 0.4 * (h >>> 24) / 255 : 1));
      }
      z += D * on * (0.42 * (1 - big) * pk * (0.7 + 0.45 * rough) + 0.26 * big * ring * (0.6 + 0.6 * rough));
      if (det > 0) {
        const hum = smooth(0.18, 0.6, r + 0.25 * noise(X * 2.2, Y * 2.2, k.ph, I + 11)) * smooth(0.9, 0.7, r);
        z += D * det * cx * hum
          * (0.006 * noise(X * 16, Y * 16, k.ph, I + 12) + 0.0015 * noise(X * 37, Y * 37, k.ph, I + 13));
      }
    } else if (det > 0) {
      z += D * det * 0.02 * noise(ca * 7, sa * 7, r * 1.5, I + 14) * smooth(0.2, 0.7, r) * smooth(1, 0.9, r);
    }
  } else {
    z = H * (1 / (r * r * r) - REACH_INV3) / (1 - REACH_INV3);
    if (det > 0 && r < RIM_DETAIL_TO) {
      const l = log2(r);
      z += H * det * (1 - smooth(1.6, RIM_DETAIL_TO, r)) * smooth(1, 1.12, r)
        * (0.12 * noise(ca * 9, sa * 9, l * 5 + k.ph, I + 15) + 0.08 * noise(ca * 21, sa * 21, l * 7, I + 16)) / r;
    }
    if (k.sheets > 0 && det > 0) {
      // source: Mouginis-Mark & Baloga 2006 (SEARCH), fluidized ejecta ramparts 20-180 m
      const cusp = (n: number, q: number) => {
        const v = noise(ca * n, sa * n, k.ph + q, I + 30);
        return Math.sqrt(v * v + 0.02);
      };
      let y = 0;
      for (let q = 0; q < k.sheets; q++) {
        const far = (q !== 0 ? 1.55 : 2.15)
          + 0.26 * noise(ca * 1.3, sa * 1.3, k.ph + q, I + 31)
          - 0.3 * (cusp(2.6, q) - 0.8) * (q !== 0 ? 0.6 : 1)
          - 0.1 * (cusp(7, q) - 0.8);
        const Hr = Math.min(180, Math.max(20, 0.2 * H)) * (q !== 0 ? 1.25 : 1)
          * sat(0.75 + 0.35 * noise(ca * 4, sa * 4, k.ph + q, I + 32));
        const aOff = far - r;
        const sheet = 0.3 * Hr * smooth(-0.012, 0.03, aOff);
        const ridgeArg = aOff / 0.13;
        const ridge = Hr * (aOff > 0 ? exp(-(ridgeArg * ridgeArg)) * smooth(-0.035, 0.03, aOff) : smooth(-0.035, 0.03, aOff));
        y = Math.max(y, 0) + sheet + ridge * 0.85;
      }
      z = z * (1 - 0.35 * smooth(1.05, 1.4, r)) + y * smooth(1.02, 1.3, r)
        + 0.05 * Math.min(H, 400) * smooth(1.1, 1.3, r) * smooth(2.2, 1.5, r)
        * noise(ca * 24, sa * 24, r * 0.8 + k.ph, I + 33) * shown(k.R * 0.2, texel);
    }
    if (basin > 0) {
      const basinArg = (r - 1.42 - 0.05 * noise(ca * 2, sa * 2, k.ph, I + 17)) / 0.07;
      z += basin * H * 0.55
        * exp(-(basinArg * basinArg))
        * sat(0.6 + 0.5 * noise(ca * 5, sa * 5, k.ph, I + 18));
    }
  }
  z += 1.1 * basin * H * massif * smooth(0.6, 0.95, r) * smooth(1.9, 1.3, r);
  if (k.fill > 0) {
    const level = H - D * (1 - k.fill), q = 0.06 * D, dz = z - level;
    // source: OURS, beyond the rim what rounds the edge of the fill fades out, or the ground drops by a thirtieth of the crater's depth where its reach ends, a thin line round every filled basin
    z += (0.5 * (level - z + Math.sqrt(dz * dz + q * q)) - 0.5 * q) * smooth(REACH, 1, r);
    if (z > 0) {
      z *= 1 - k.fill * sat(
        0.8 + 0.6 * noise(ca * 2.2, sa * 2.2, k.ph, I + 23) + 0.35 * noise(ca * 6, sa * 6, k.ph, I + 24),
      );
    }
  }
  if (roundM > 0) {
    // source: geometry, an edge between two slopes under a normal spread: the spread times the change of slope times the bell less its tail, here within 0.003 of it
    const wall = 1 - 0.6 * cx - 0.12 * big, wide = Math.min(roundM / k.R, 0.2 * wall), x = Math.abs(r - 1) / wide;
    if (x < 4) z -= (D * mix(2, 1.56, cx) / wall + 3 * H) * wide * 0.3989 * exp(-x * (1.253 + 0.35 * x));
    const below = Math.abs(r - floor) / wide;
    if (cx > 0 && below < 4) z += D * 0.72 * cx / wall * wide * 0.3989 * exp(-below * (1.253 + 0.35 * below));
  }
  lay(k, r, z, w, g);
  // source: OURS, past the detail of the rim no rubble lies, and blocks older than nine of their lifetimes are gone
  if (!g.heightAlone && r > 0.8 && r < RIM_DETAIL_TO && g.rubble !== undefined && (!g.blocks || blocksRemain(k.n1, g.blocks.lastN1))) {
    g.rubble = Math.max(
      g.rubble,
      w * f * (1 - k.fill) * smooth(0.8, 0.97, r) * (g.blocks ? exp(-k.n1 / g.blocks.lastN1) * smooth(0.5, 1.5, D / g.blocks.soilM) : 1)
        * smooth(2, 1.05, r + 0.25 * noise(ca * 5, sa * 5, k.ph, I + 25) * (r - 0.8)),
    );
  }
  if (r < 1.6) {
    const c = (1 - smooth(1.0, 1.6, r)) * w;
    g.cover.push(c, k.n1);
    g.n1 = g.n1 + (Math.min(g.n1, k.n1) - g.n1) * c;
  }
}

interface CraterAxes { east: Vector3; north: Vector3; radiusOf: typeof len }
const axes = new WeakMap<Vector3, CraterAxes>();

export function craterAxes(k: Crater, radiusOf = len): CraterAxes {
  const n = k.c;
  let frame = axes.get(n);
  if (frame?.radiusOf !== radiusOf) {
    const rl = radiusOf(n), e = hypot(n[0], n[1]) || 1;
    const east: Vector3 = [-n[1] / e, n[0] / e, 0];
    const north: Vector3 = [-n[2] * n[0] / (e * rl), -n[2] * n[1] / (e * rl), e / rl];
    axes.set(n, frame = { east, north, radiusOf });
  }
  return frame;
}

export function craterAngle(k: Crater, v: Vector3, radiusOf = len): number {
  const frame = craterAxes(k, radiusOf);
  return bearing(v, frame.north, frame.east);
}

function bearing(v: Vector3, north: Vector3, east: Vector3) {
  return atan2(dot(v, north), dot(v, east));
}

const slopeMemo = new Map<CraterLaw, Map<number, Map<number, number>>>();

export function lostCraterSlope(texel: number, n1: number, l: CraterLaw): number {
  if (n1 <= 1e-9) return 0;
  let memo = slopeMemo.get(l);
  if (!memo) slopeMemo.set(l, memo = new Map());
  let row = memo.get(texel);
  if (!row) memo.set(texel, row = new Map());
  const x = log(n1) / 0.03, i = Math.floor(x);
  const at = (k: number) => {
    let v = row!.get(k);
    if (v === undefined) row!.set(k, v = lostSlope(texel, exp(k * 0.03), l));
    return v;
  };
  return mix(at(i), at(i + 1), x - i);
}

function lostSlope(texel: number, n1: number, l: CraterLaw): number {
  let s = 0;
  for (let D = two(Math.floor(log2(texel * 4))); D >= Math.max(l.dmin, 0.02); D /= 2) {
    const w = shown(1.35 * D, texel), n = density(D, n1, l);
    const sh = shape(1.35 * D, l), rd = 0.68 * D, sl = sh.depth / rd;
    s += (1 - w * w) * Math.min(1, n * Math.PI * rd * rd) * 0.35 * sl * sl;
  }
  return s;
}

function outsideAge(k: Crater, from: number, to: number): boolean {
  const edge = k.lavaN1;
  return edge !== undefined && (from > 0 || to < 1e30) ? (k.n1 > edge) !== (from > 0) : k.n1 <= from || k.n1 > to;
}

export function stampPatchCraters<T extends CraterGround>(
  craters: Crater[],
  p: Vector3,
  texel: number,
  g: T,
  base: number,
  stampFn: (k: Crater, d: number, along: Vector3, texel: number, g: T, base: number) => void,
  from = -1,
  to = 1e30,
): void {
  for (const k of craters) {
    if (outsideAge(k, from, to)) continue;
    const dx = p[0] - k.c[0], dy = p[1] - k.c[1], dz = p[2] - k.c[2];
    const q = dx * dx + dy * dy + dz * dz, reach = g.bared === undefined ? REACH * k.R : impactReachM(k.R, texel);
    if (q < reach * reach) stampFn(k, Math.sqrt(q), [dx, dy, dz], texel, g, base);
  }
}
