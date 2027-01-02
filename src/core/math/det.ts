const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
const HI = new Uint8Array(new Uint32Array([1]).buffer)[0] ? 1 : 0, LO = 1 - HI;
const LN2_A = 0.693147180369123816490, LN2_B = 1.90821492927058770002e-10;
const LOG2_E = 1.4426950408889634;

export function two(k: number): number {
  if (Number.isNaN(k)) return NaN;
  if (k < -1022) return k < -1074 ? 0 : two(k + 54) * 5.551115123125783e-17;
  if (k > 1023) return Infinity;
  u32[HI] = (k + 1023) << 20;
  u32[LO] = 0;
  return f64[0]!;
}

// source: Maclaurin coefficients 1/n! through n = 15, |r| <= 0.5.
function expTail(r: number) {
  const high = 2.505210838544172e-8 + r * (2.08767569878681e-9 + r * (1.6059043836821613e-10 +
    r * (1.1470745597729725e-11 + r * 7.647163731819816e-13)));
  const mid = 0.001388888888888889 + r * (0.0001984126984126984 + r * (2.48015873015873e-5 +
    r * (2.7557319223985893e-6 + r * (2.755731922398589e-7 + r * high))));
  return r * (1 + r * (0.5 + r * (0.16666666666666666 + r * (0.041666666666666664 + r * (0.008333333333333333 + r * mid)))));
}
function scaleExp(r: number, k: number) {
  const value = 1 + expTail(r);
  if (k > 1023) return value * two(1023) * 2;
  if (k < -1022) return value * two(k + 54) * 5.551115123125783e-17;
  return value * two(k);
}
export function exp(x: number) {
  if (x < -746) return 0;
  if (x > 709.782712893384) return Infinity;
  const k = Math.round(x * LOG2_E);
  return scaleExp((x - k * LN2_A) - k * LN2_B, k);
}
export function pow2(x: number) {
  if (x < -1075) return 0;
  if (x >= 1024) return Infinity;
  const k = Math.round(x);
  if (x === k) return two(k);
  const f = x - k;
  return scaleExp(f * LN2_A + f * LN2_B, k);
}
// source: x log(10) = k log(2) + (x - k log10(2)) log(10), log10(2) split after 34 binary places.
export function pow10(x: number) {
  if (x < -324) return 0;
  if (x > 308.25471555991675) return Infinity;
  const k = Math.round(x * 3.321928094887362);
  return scaleExp(((x - k * 0.30102999560767785) - k * 5.630334806675098e-11) * 2.302585092994046, k);
}
export function expm1(x: number) {
  return Math.abs(x) <= 0.5 ? expTail(x) : exp(x) - 1;
}

// source: log(1+f) = 2 atanh(f/(2+f)), odd series through 21, regrouped as in fdlibm e_log.
function logMantissa(f: number) {
  const s = f / (2 + f), z = s * s, half = 0.5 * f * f;
  const high = 0.15384615384615385 + z * (0.13333333333333333 + z * (0.11764705882352941 +
    z * (0.10526315789473684 + z * 0.09523809523809523)));
  const tail = z * (0.6666666666666666 + z * (0.4 + z * (0.2857142857142857 +
    z * (0.2222222222222222 + z * (0.18181818181818182 + z * high)))));
  return f - (half - s * (half + tail));
}
function logarithm(x: number, binary: boolean) {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  if (x === Infinity) return x;
  let k = 0;
  if (x < 2.2250738585072014e-308) { x *= 1.8014398509481984e16; k = -54; }
  f64[0] = x;
  k += (u32[HI]! >>> 20) - 1023;
  u32[HI] = (u32[HI]! & 0xfffff) | 0x3ff00000;
  let m = f64[0]!;
  if (m > 1.4142135623730951) { m *= 0.5; k++; }
  const rest = logMantissa(m - 1);
  return binary ? k + rest * LOG2_E : k * LN2_A + (rest + k * LN2_B);
}
export const log = (x: number) => logarithm(x, false);
export const log2 = (x: number) => logarithm(x, true);
export const log10 = (x: number) => log(x) * 0.4342944819032518;
export function log1p(x: number) {
  if (x >= -0.29 && x <= 0.41) return logMantissa(x);
  const sum = 1 + x;
  if (sum <= 0 || sum === Infinity) return log(sum);
  const lost = x > 1 ? 1 - (sum - x) : x - (sum - 1);
  return log(sum) + lost / sum;
}
export function pow(x: number, y: number): number {
  if (y === 0) return 1;
  if (y === 1) return x;
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x === 0) return y < 0 ? Infinity : 0;
  if (x < 0) {
    if (!Number.isInteger(y)) return NaN;
    const magnitude = exp(y * log(-x));
    return Math.abs(y) % 2 === 1 ? -magnitude : magnitude;
  }
  return exp(y * log(x));
}
export const positivePower = (x: number, y: number) => x <= 0 ? 0 : pow(x, y);
// source: linear interpolation of the base-two exponent, Halley's method twice, then Newton's method.
export function cbrt(x: number): number {
  if (x === 0 || !Number.isFinite(x)) return x;
  const a = Math.abs(x);
  if (a < 2.2250738585072014e-308) return cbrt(x * 1.8014398509481984e16) / 262144;
  f64[0] = a;
  u32[HI] = (u32[HI]! + 2 * (1023 << 20)) / 3;
  u32[LO] = 0;
  let r = f64[0]!;
  for (let i = 0; i < 2; i++) {
    const q = a / (r * r);
    r *= (2 * q + r) / (q + 2 * r);
  }
  return Math.sign(x) * (r + (a / (r * r) - r) / 3);
}

export function hypot(x = 0, y = 0, z = 0, ...values: number[]) {
  let scale = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
  if (scale === Infinity || (Number.isNaN(scale) &&
    (Math.abs(x) === Infinity || Math.abs(y) === Infinity || Math.abs(z) === Infinity))) return Infinity;
  for (const value of values) {
    const magnitude = Math.abs(value);
    if (magnitude === Infinity) return Infinity;
    scale = Math.max(scale, magnitude);
  }
  if (scale === 0 || Number.isNaN(scale)) return scale;
  x /= scale; y /= scale; z /= scale;
  // source: Kahan compensated summation of squares scaled by the largest magnitude.
  const first = x * x, second = y * y;
  let sum = first + second, lost = second - (sum - first), square = z * z;
  for (const value of values) {
    const corrected = square + lost, next = sum + corrected;
    lost = corrected - (next - sum);
    sum = next;
    const scaled = value / scale;
    square = scaled * scaled;
  }
  return scale * Math.sqrt(sum + (square + lost));
}
export function whole(x: number, n: number) {
  let product = 1;
  for (let i = Math.abs(n); i > 0; i--) product *= x;
  return n < 0 ? 1 / product : product;
}
// source: tanh(x) = (1 - exp(-2x)) / (1 + exp(-2x)), evaluated without cancellation.
export function tanh(x: number) {
  const delta = -expm1(-2 * Math.abs(x));
  return Math.sign(x) * delta / (2 - delta);
}

export const cosh = (x: number) => (exp(x) + exp(-x)) / 2;
export function sinh(x: number) {
  const a = Math.abs(x);
  if (a > 709) {
    const root = exp(a * 0.5);
    return Math.sign(x) * (0.5 * root) * root;
  }
  const e = expm1(a);
  return Math.sign(x) * (e + e / (1 + e)) / 2;
}
export function asinh(x: number) {
  const a = Math.abs(x);
  if (a > 1e150) return Math.sign(x) * (log(a) + (LN2_A + LN2_B));
  const square = a * a;
  return Math.sign(x) * log1p(a + square / (1 + Math.sqrt(1 + square)));
}
// source: fdlibm e_acosh, log1p((x-1) + sqrt((x-1)(x+1))) and log(x) + log(2) for large x.
export function acosh(x: number) {
  if (x < 1) return NaN;
  if (x >= 268435456) return log(x) + (LN2_A + LN2_B);
  const delta = x - 1;
  return log1p(delta + Math.sqrt(delta * (x + 1)));
}
// source: fdlibm e_atanh, half of log1p(2|x|/(1-|x|)), split near zero to keep the leading term.
export function atanh(x: number) {
  const a = Math.abs(x);
  if (a > 1) return NaN;
  const twice = 2 * a;
  const ratio = a < 0.5 ? twice + twice * a / (1 - a) : twice / (1 - a);
  return Math.sign(x) * (0.5 * log1p(ratio));
}

const HALF_PI = 1.5707963267948966, HALF_PI_LOW = 6.123233995736766e-17;
const QUARTER_PI = 0.7853981633974483, TAU = 6.283185307179586;

// source: Chebyshev expansion of (asin(x)-x)/x³ in x² on [0, 1/4], through degree 13.
function asinTail(x: number, z: number) {
  const high = 0.009335970060991405 + z * (0.0029838811037374503 + z * (0.01970071180526169 +
    z * (-0.01944563642504257 + z * 0.0297378456439969)));
  const mid = 0.02237215737767329 + z * (0.01735281834070849 + z * (0.013963748435199949 +
    z * (0.011566830427132645 + z * (0.009618864779963437 + z * high))));
  return x * z * (0.16666666666666666 + z * (0.07500000000000125 + z * (0.04464285714253574 +
    z * (0.030381944476963723 + z * mid))));
}
// source: half-angle identity, sqrt rounded down to 26 significant bits for an exact square.
function halfAngle(x: number, from: number, low: number) {
  const z = (1 - x) * 0.5, root = Math.sqrt(z);
  if (z === 0) return from;
  f64[0] = root;
  u32[LO] = u32[LO]! & 0xf8000000;
  const head = f64[0]!, tail = (z - head * head) / (root + head);
  return (from - 2 * head) - (2 * (tail + asinTail(root, z)) - low);
}
export function asin(x: number) {
  const a = Math.abs(x);
  if (a <= 0.5) return x + asinTail(x, x * x);
  return Math.sign(x) * halfAngle(a, HALF_PI, HALF_PI_LOW);
}
export function acos(x: number) {
  if (x > 0.5) return x === 1 ? 0 : -halfAngle(x, 0, 0);
  if (x < -0.5) return halfAngle(-x, 3.141592653589793, 2 * HALF_PI_LOW);
  return HALF_PI - (x + (asinTail(x, x * x) - HALF_PI_LOW));
}

// source: Chebyshev expansion of (atan(x)-x)/x³ in x² on [0, (sqrt(2)-1)²], through degree 11.
function atanTail(x: number) {
  const z = x * x;
  const high = -0.05230650466327199 + z * (0.04552443484766285 + z * (-0.0345913892781874 + z * 0.01630779074543549));
  const mid = -0.09090908759150944 + z * (0.07692296528186224 + z * (-0.06666427474809959 + z * (0.05878957114602006 + z * high)));
  return x * z * (-0.3333333333333333 + z * (0.1999999999999981 + z * (-0.14285714285661172 + z * (0.11111111105277102 + z * mid))));
}
export function atan(x: number) {
  const a = Math.abs(x);
  if (a <= 0.41421356237309503) return x === 0 ? x : x + atanTail(x);
  const reciprocal = a > 2.414213562373095;
  const r = reciprocal ? -1 / a : (a - 1) / (a + 1);
  const angle = reciprocal ? HALF_PI : QUARTER_PI, low = reciprocal ? HALF_PI_LOW : HALF_PI_LOW * 0.5;
  return Math.sign(x) * (angle + (r + (atanTail(r) + low)));
}
export function atan2(y: number, x: number) {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (y === 0) return x < 0 || Object.is(x, -0) ? (Object.is(y, -0) ? -Math.PI : Math.PI) : y;
  const a = Math.abs(x), b = Math.abs(y);
  if (b > a) return Math.sign(y) * (HALF_PI - (atan(x / b) - HALF_PI_LOW));
  const angle = a === b ? QUARTER_PI : atan(b / a);
  return Math.sign(y) * (x < 0 ? Math.PI - (angle - 2 * HALF_PI_LOW) : angle);
}

type Pair = { s: number; c: number };
// source: Maclaurin series on [-π/4, π/4], sine through degree 17, cosine through degree 16.
function quadrant(q: number, x: number, out: Pair) {
  const z = x * x;
  const sHigh = -2.505210838544172e-8 + z * (1.6059043836821613e-10 + z * (-7.647163731819816e-13 + z * 2.8114572543455206e-15));
  const cHigh = -2.755731922398589e-7 + z * (2.08767569878681e-9 + z * (-1.1470745597729725e-11 + z * 4.779477332387385e-14));
  const s = x * (1 + z * (-0.16666666666666666 + z * (0.008333333333333333 +
    z * (-0.0001984126984126984 + z * (2.7557319223985893e-6 + z * sHigh)))));
  const c = 1 + z * (-0.5 + z * (0.041666666666666664 + z * (-0.001388888888888889 +
    z * (2.48015873015873e-5 + z * cHigh))));
  switch (q & 3) {
    case 0: out.s = s; out.c = c; break;
    case 1: out.s = c; out.c = -s; break;
    case 2: out.s = -s; out.c = -c; break;
    default: out.s = -c; out.c = s;
  }
  return out;
}
export function turn(t: number, out: Pair = { s: 0, c: 0 }) {
  if (Math.abs(t) >= 4503599627370496 && Number.isFinite(t)) t = 0;
  const q = Math.round(t * 4);
  return quadrant(q, (q === 0 ? t : t - q * 0.25) * TAU, out);
}

type Reduction = { angle: number; low: number; quadrant: number };
// source: Payne and Hanek reduction, floor(2/π * 2^1280) and floor(π/2 * 2^192).
const TWO_OVER_PI = 13251790849168942109612193564237285510574518571617059678496723384145870806859859435686276441620781402849332694742024761255273538807538682593506644434241105882616071464297529494277474383182443908304918445910366742700125653237641914110187843538649843155020586987044906594964439354304862046326799620084390378707649808410401539323558882109796595731766708511136152951336230699275587719280157n;
const PI_OVER_TWO = 9860048348863269281198066682114134445731725432595044866280n;
function largeRadians(x: number, out: Reduction) {
  out.low = 0;
  if (!Number.isFinite(x)) { out.angle = NaN; out.quadrant = 0; return; }
  f64[0] = Math.abs(x);
  const exponent = (u32[HI]! >>> 20) - 1023;
  const significand = BigInt(((u32[HI]! & 0xfffff) + 0x100000) * 4294967296 + u32[LO]!);
  const fixed = (significand * TWO_OVER_PI) >> BigInt(1280 + 52 - exponent - 192);
  const octant = Number(BigInt.asUintN(3, fixed >> 191n));
  out.quadrant = Math.sign(x) * Math.round(octant * 0.5);
  const scaled = BigInt.asIntN(192, fixed) * PI_OVER_TWO;
  const head = Number(scaled), factor = Math.sign(x) * 2.5379418373156492e-116;
  out.angle = head * factor;
  out.low = Number(scaled - BigInt(head)) * factor;
}

// source: Cody-Waite reduction, π/2 split at binary places 32, 65 and 98.
function radians(x: number, out: Reduction) {
  if (Math.abs(x) > 1e6) return largeRadians(x, out);
  const q = Math.round(x * 0.6366197723675814);
  const head = x - q * 1.5707963267341256;
  const second = q * 6.077100506303966e-11;
  const middle = head - second;
  const tail = q * 2.0222662487111665e-21 + q * 8.4784276603689e-32;
  out.angle = q === 0 ? x : middle - tail;
  out.low = ((head - middle) - second) + ((middle - out.angle) - tail);
  out.quadrant = q;
}
const reduced = { angle: 0, low: 0, quadrant: 0 }, sc = { s: 0, c: 0 };
export function sin(x: number) { radians(x, reduced); return quadrant(reduced.quadrant, reduced.angle, sc).s; }
export function cos(x: number) { radians(x, reduced); return quadrant(reduced.quadrant, reduced.angle, sc).c; }

// source: Chebyshev expansion of (tan(x)-x)/x³ in x² on [0, (π/4)²], through degree 15.
export function tan(x: number) {
  radians(x, reduced);
  const r = reduced.angle, z = r * r;
  const high = -1.0439325291988485e-5 + z * (1.973301286420685e-5 + z * (-9.839681981050014e-6 + z * 3.9700580658898345e-6));
  const mid = 0.00023864830977061746 + z * (9.881425817176068e-5 + z * (3.381667834077034e-5 + z * (2.7306126061404187e-5 + z * high)));
  const low = 0.008863235469608129 + z * (0.0035921290641408535 + z * (0.0014558229225815871 + z * (0.0005901155153666879 + z * mid)));
  const tail = r * z * (0.3333333333333333 + z * (0.13333333333333364 + z * (0.05396825396821434 + z * (0.021869488538289978 + z * low))));
  const correction = tail + reduced.low * (1 + (r + tail) * (r + tail));
  const t = r + correction;
  if (!(reduced.quadrant & 1)) return r === 0 ? r : t;
  // source: fdlibm k_tan, product of two truncated heads for the reciprocal residual.
  f64[0] = t; u32[LO] = 0;
  const head = f64[0]!, rest = correction - (head - r);
  const inverse = -1 / t;
  f64[0] = inverse; u32[LO] = 0;
  const first = f64[0]!;
  return first + inverse * ((1 + first * head) + first * rest);
}
