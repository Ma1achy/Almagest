import type { EarBody, Hertz, Metres, Seconds, SoundSpeed } from '../room/faces';

type Ears = Pick<EarBody, 'headRadiusM' | 'earDistanceM'>;

const MAX_ORDER = 72;
const J_MU = new Float64Array(MAX_ORDER + 20);
const Y_MU = new Float64Array(MAX_ORDER + 20);
const J_RHO = new Float64Array(MAX_ORDER + 20);
const Y_RHO = new Float64Array(MAX_ORDER + 20);
const PAIR_A = new Float64Array(2);
const enum Asked { headRadiusM, distanceM, cosIncidence, frequencyHz, soundMps, x }
// source: v8.dev/blog/react-cliff: a double handed from one function to another gets a heap object of its own; a typed array holds it in place.
const ASKED = new Float64Array(6);

// source: Woodworth and Schlosberg 1954 Experimental Psychology, ray + great-circle creep arrival time on a hard sphere
function woodworthEarDelayS(radiusM: Metres, theta: number, soundMps: number): Seconds {
  const halfPi = 0.5 * Math.PI;
  return theta <= halfPi ? -(radiusM / soundMps) * Math.cos(theta) : (radiusM / soundMps) * (theta - halfPi);
}

// source: Euclidean near-field line-of-sight + tangent geodesic diffraction creep on a sphere of radius a
function earDelayInto(ears: Ears, distancesM: ArrayLike<Metres>, way: number, cosines: Float64Array, medium: SoundSpeed, ear: number, out: Float64Array): void {
  const distanceM = distancesM[way]!, soundMps = medium.soundMps, apart = ears.earDistanceM, a = 0.5 * (apart > 0 ? apart : 2 * ears.headRadiusM);
  if (!(soundMps > 0) || !(a > 0)) { out[ear] = 0; return; }
  const cosTheta = Math.max(-1, Math.min(1, cosines[ear]!)), theta = Math.acos(cosTheta);
  if (!(distanceM <= 1e4 * a)) {
    out[ear] = woodworthEarDelayS(a, theta, soundMps);
    return;
  }
  const r = Math.max(distanceM, 1.001 * a), thetaT = Math.acos(a / r);
  if (theta <= thetaT) {
    const d = Math.sqrt(r * r + a * a - 2 * r * a * cosTheta);
    out[ear] = (a * a - 2 * r * a * cosTheta) / (d + r) / soundMps;
    return;
  }
  const tangentM = Math.sqrt(r * r - a * a);
  out[ear] = ((-a * a) / (tangentM + r) + a * (theta - thetaT)) / soundMps;
}

export function sphereEarDelaysInto(ears: Ears, distancesM: ArrayLike<Metres>, way: number, cosines: Float64Array, medium: SoundSpeed, out: Float64Array): void {
  earDelayInto(ears, distancesM, way, cosines, medium, 0, out);
  earDelayInto(ears, distancesM, way, cosines, medium, 1, out);
}

function fillSphericalBessels(maxM: number, jOut: Float64Array, yOut: Float64Array): void {
  const x = ASKED[Asked.x]!;
  const sinX = Math.sin(x);
  const cosX = Math.cos(x);
  const invX = 1 / x;
  const exactJ0 = sinX * invX;
  const exactJ1 = sinX * invX * invX - cosX * invX;

  yOut[0] = -cosX * invX;
  yOut[1] = -cosX * invX * invX - sinX * invX;
  for (let m = 1; m <= maxM; m++) {
    yOut[m + 1] = ((2 * m + 1) * invX) * yOut[m]! - yOut[m - 1]!;
  }

  // source: Abramowitz and Stegun 1964 §10.1 spherical Bessel upward recurrence (maxM + 1 <= x) and Miller downward recurrence (maxM > x)
  if (maxM + 1 <= x) {
    jOut[0] = exactJ0;
    jOut[1] = exactJ1;
    for (let m = 1; m <= maxM; m++) {
      jOut[m + 1] = ((2 * m + 1) * invX) * jOut[m]! - jOut[m - 1]!;
    }
    return;
  }

  const baseTop = maxM > x ? maxM : Math.ceil(x) | 0;
  const start = baseTop + (Math.ceil(4 * Math.cbrt(baseTop)) | 0) + 16;
  let next = 0;
  let curr = 1e-30;
  for (let m = start; m >= 1; m--) {
    if (m <= maxM + 1) jOut[m] = curr;
    const prev = ((2 * m + 1) * invX) * curr - next;
    next = curr;
    curr = prev;
    if (Math.abs(curr) > 1e100) {
      const scale = 1e-100;
      curr *= scale;
      next *= scale;
      const cap = m < maxM + 1 ? m : maxM + 1;
      for (let k = cap; k <= maxM + 1; k++) jOut[k] = jOut[k]! * scale;
    }
  }
  jOut[0] = curr;

  const norm = Math.abs(exactJ0) >= Math.abs(exactJ1)
    ? exactJ0 / jOut[0]!
    : exactJ1 / jOut[1]!;
  for (let m = 0; m <= maxM + 1; m++) jOut[m] = jOut[m]! * norm;
}

// source: Lord Rayleigh 1904 Theory of Sound; Duda and Martens 1998 JASA 104(5) 3048-3058 eq. 3 & eq. 5
function transferAsked(outComplex: Float64Array): void {
  const headRadiusM = ASKED[Asked.headRadiusM]!, distanceM = ASKED[Asked.distanceM]!, cosIncidence = ASKED[Asked.cosIncidence]!;
  const frequencyHz = ASKED[Asked.frequencyHz]!, soundMps = ASKED[Asked.soundMps]!;
  if (!(headRadiusM > 0) || !(soundMps > 0) || !(frequencyHz > 0)) {
    outComplex[0] = 1;
    outComplex[1] = 0;
    return;
  }
  const cosTheta = Math.max(-1, Math.min(1, cosIncidence));
  const mu = (2 * Math.PI * frequencyHz * headRadiusM) / soundMps;
  const farField = !(distanceM <= 1e4 * headRadiusM);
  const rho = Math.max(1.02, distanceM / headRadiusM);

  if (mu < 1e-4) {
    if (farField) {
      outComplex[0] = 1;
      outComplex[1] = 1.5 * mu * cosTheta;
      return;
    }
    let sum = 1;
    let pPrev = 1;
    let pCurr = cosTheta;
    let invRhoPow = 1 / rho;
    sum += (3 / 2) * pCurr * invRhoPow;
    for (let m = 2; m <= 24; m++) {
      invRhoPow /= rho;
      const pNext = ((2 * m - 1) * cosTheta * pCurr - (m - 1) * pPrev) / m;
      const term = ((2 * m + 1) / (m + 1)) * pNext * invRhoPow;
      sum += term;
      if (Math.abs(term) < 1e-13) break;
      pPrev = pCurr;
      pCurr = pNext;
    }
    outComplex[0] = sum;
    outComplex[1] = 0;
    return;
  }

  let maxM = Math.ceil(mu + 4 * Math.cbrt(mu) + 12) | 0;
  if (maxM < 14) maxM = 14;
  if (maxM > MAX_ORDER) maxM = MAX_ORDER;

  ASKED[Asked.x] = mu;
  fillSphericalBessels(maxM, J_MU, Y_MU);
  if (!farField) {
    ASKED[Asked.x] = mu * rho;
    fillSphericalBessels(maxM, J_RHO, Y_RHO);
  }

  let sumRe = 0;
  let sumIm = 0;
  let pPrev2 = 1;
  let pPrev1 = cosTheta;

  for (let m = 0; m <= maxM; m++) {
    let pm: number;
    if (m === 0) {
      pm = 1;
    } else if (m === 1) {
      pm = cosTheta;
    } else {
      pm = ((2 * m - 1) * cosTheta * pPrev1 - (m - 1) * pPrev2) / m;
      pPrev2 = pPrev1;
      pPrev1 = pm;
    }

    // source: Abramowitz and Stegun 1964 eq. 10.1.21 & 10.1.17 spherical Hankel derivative
    const dJm = m === 0 ? -J_MU[1]! : J_MU[m - 1]! - ((m + 1) / mu) * J_MU[m]!;
    const dYm = m === 0 ? -Y_MU[1]! : Y_MU[m - 1]! - ((m + 1) / mu) * Y_MU[m]!;
    const dhRe = dJm;
    const dhIm = -dYm;
    const denom = dhRe * dhRe + dhIm * dhIm;
    if (!(denom > 0 && denom < Infinity)) break;

    let numRe = 0;
    let numIm = 0;
    if (farField) {
      const mod = m & 3;
      if (mod === 0) { numRe = 0; numIm = 1; }
      else if (mod === 1) { numRe = -1; numIm = 0; }
      else if (mod === 2) { numRe = 0; numIm = -1; }
      else { numRe = 1; numIm = 0; }
    } else {
      numRe = J_RHO[m]!;
      numIm = -Y_RHO[m]!;
    }

    const radialMag = Math.sqrt(numRe * numRe + numIm * numIm) / Math.sqrt(denom);
    const weight = (2 * m + 1) * pm / denom;
    const termRe = weight * (numRe * dhRe + numIm * dhIm);
    const termIm = weight * (numIm * dhRe - numRe * dhIm);
    if (!(Math.abs(termRe) + Math.abs(termIm) < Infinity)) break;
    sumRe += termRe;
    sumIm += termIm;
    if (m > mu + 4 && (2 * m + 1) * radialMag < 1e-13 * (Math.abs(sumRe) + Math.abs(sumIm))) {
      break;
    }
  }

  if (farField) {
    const scale = -1 / (mu * mu);
    outComplex[0] = scale * sumRe;
    outComplex[1] = scale * sumIm;
  } else {
    const scale = -rho / mu;
    const phase = mu * rho;
    const c = Math.cos(phase) * scale;
    const s = Math.sin(phase) * scale;
    outComplex[0] = c * sumRe - s * sumIm;
    outComplex[1] = c * sumIm + s * sumRe;
  }
}

export function sphereMagnitude(
  headRadiusM: Metres,
  distanceM: Metres,
  cosIncidence: number,
  frequencyHz: Hertz,
  soundMps: number,
): number {
  ASKED[Asked.headRadiusM] = headRadiusM;
  ASKED[Asked.distanceM] = distanceM;
  ASKED[Asked.cosIncidence] = cosIncidence;
  ASKED[Asked.frequencyHz] = frequencyHz;
  ASKED[Asked.soundMps] = soundMps;
  transferAsked(PAIR_A);
  return Math.sqrt(PAIR_A[0]! * PAIR_A[0]! + PAIR_A[1]! * PAIR_A[1]!);
}

export function sphereMagnitudesInto(ears: Ears, distancesM: ArrayLike<Metres>, way: number, cosines: Float64Array, bandsHz: ArrayLike<Hertz>, medium: SoundSpeed, left: Float64Array, right: Float64Array): void {
  ASKED[Asked.headRadiusM] = ears.headRadiusM;
  ASKED[Asked.distanceM] = distancesM[way]!;
  ASKED[Asked.soundMps] = medium.soundMps;
  for (let ear = 0; ear < 2; ear++) {
    const out = ear === 0 ? left : right;
    ASKED[Asked.cosIncidence] = cosines[ear]!;
    for (let b = 0; b < out.length; b++) {
      ASKED[Asked.frequencyHz] = bandsHz[b]!;
      transferAsked(PAIR_A);
      out[b] = Math.sqrt(PAIR_A[0]! * PAIR_A[0]! + PAIR_A[1]! * PAIR_A[1]!);
    }
  }
}
