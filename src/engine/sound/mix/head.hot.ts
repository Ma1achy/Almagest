import { BANDS } from './bands.hot';
import { BAND_HZ, type EarBody, type Hertz, type Metres, type OutputMode, type PinnaShape, type SoundSpeed, type UnitVec3 } from '../room/faces';
import { sphereEarDelaysInto, sphereMagnitudesInto } from './sphere.hot';

// source: Algazi, Avendano and Duda 2001 JAES 49(6) 472-479 CIPIC average adult head and pinna dimensions
export const DEFAULT_PINNA: PinnaShape = { scale: 1, depth: 1, fold: 1 };
export const HUMAN_BODY: EarBody = {
  headRadiusM: 0.0875,
  earDistanceM: 0.175,
  earBackRad: 0.12,
  shoulder: 1,
  pinna: DEFAULT_PINNA,
};
export const BARE_SPHERE_BODY: EarBody = {
  headRadiusM: 0.0875,
  earDistanceM: 0.175,
  earBackRad: 0,
  shoulder: 0,
  pinna: { scale: 0, depth: 1, fold: 0 },
};

export interface HeadScratch {
  axes: Float64Array;
  delayS: Float64Array;
  shoulderDelayS: Float64Array;
  shoulderGain: Float64Array;
  bandLeft: Float64Array;
  bandRight: Float64Array;
  biquadLeft: Float64Array;
  biquadRight: Float64Array;
  biquadActive: number;
  localCoords: Float64Array;
}

export function makeHeadScratch(): HeadScratch {
  return {
    axes: new Float64Array(9),
    delayS: new Float64Array(2),
    shoulderDelayS: new Float64Array(2),
    shoulderGain: new Float64Array(2),
    bandLeft: new Float64Array(BANDS),
    bandRight: new Float64Array(BANDS),
    biquadLeft: new Float64Array(10),
    biquadRight: new Float64Array(10),
    biquadActive: 0,
    localCoords: new Float64Array(3),
  };
}

export function updateListenerAxes(ahead: ArrayLike<number>, up: ArrayLike<number>, upAt: number, axesOut: Float64Array): void {
  let fx = ahead[0]!, fy = ahead[1]!, fz = ahead[2]!;
  const ux0 = up[upAt]!, uy0 = up[upAt + 1]!, uz0 = up[upAt + 2]!;
  const fn = Math.sqrt(fx * fx + fy * fy + fz * fz);
  if (fn > 1e-12) { fx /= fn; fy /= fn; fz /= fn; }
  else { fx = 0; fy = 0; fz = -1; }

  let rx = fy * uz0 - fz * uy0;
  let ry = fz * ux0 - fx * uz0;
  let rz = fx * uy0 - fy * ux0;
  let rn = Math.sqrt(rx * rx + ry * ry + rz * rz);
  if (rn < 1e-9) {
    if (Math.abs(fx) < 0.9) { rx = 0; ry = fz; rz = -fy; }
    else { rx = -fz; ry = 0; rz = fx; }
    rn = Math.sqrt(rx * rx + ry * ry + rz * rz);
  }
  rx /= rn; ry /= rn; rz /= rn;

  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  axesOut[0] = rx; axesOut[1] = ry; axesOut[2] = rz;
  axesOut[3] = ux; axesOut[4] = uy; axesOut[5] = uz;
  axesOut[6] = fx; axesOut[7] = fy; axesOut[8] = fz;
}

const COSINES = new Float64Array(2);
const N1 = 0, N2 = 4;
const NOTCHES = new Float64Array(8);

function setIdentityBiquad(coeffs: Float64Array, stageOffset: number): void {
  coeffs[stageOffset] = 1;
  coeffs[stageOffset + 1] = 0;
  coeffs[stageOffset + 2] = 0;
  coeffs[stageOffset + 3] = 0;
  coeffs[stageOffset + 4] = 0;
}

// source: Bristow-Johnson Audio EQ Cookbook peaking EQ biquad design
function writePeakingBiquad(
  coeffs: Float64Array,
  stageOffset: number,
  notch: number,
  ear: number,
  sampleRate: Hertz,
): void {
  const centerHz = NOTCHES[notch]!, gainDb = NOTCHES[notch + 1 + ear]!, q = NOTCHES[notch + 3]!;
  if (!(sampleRate > 0) || centerHz <= 20 || centerHz >= 0.46 * sampleRate || Math.abs(gainDb) < 0.05) {
    setIdentityBiquad(coeffs, stageOffset);
    return;
  }
  const amp = 10 ** (gainDb / 40);
  const w0 = (2 * Math.PI * centerHz) / sampleRate;
  const sinW = Math.sin(w0);
  const cosW = Math.cos(w0);
  const alpha = sinW / (2 * q);
  const b0 = 1 + alpha * amp;
  const b1 = -2 * cosW;
  const b2 = 1 - alpha * amp;
  const a0 = 1 + alpha / amp;
  const a1 = -2 * cosW;
  const a2 = 1 - alpha / amp;
  const invA0 = 1 / a0;
  coeffs[stageOffset] = b0 * invA0;
  coeffs[stageOffset + 1] = b1 * invA0;
  coeffs[stageOffset + 2] = b2 * invA0;
  coeffs[stageOffset + 3] = a1 * invA0;
  coeffs[stageOffset + 4] = a2 * invA0;
}

// source: Duda and Martens 1998 (hard sphere); Brown and Duda 1998 (shoulder); Iida et al. 2007 Applied Acoustics 68(8) (P1, N1, N2 pinna cues)
export function evaluateHeadDirection(
  directionInEars: UnitVec3,
  distancesM: ArrayLike<Metres>,
  way: number,
  body: EarBody,
  medium: SoundSpeed,
  sampleRate: Hertz,
  output: OutputMode,
  out: HeadScratch,
): void {
  const axes = out.axes, soundMps = medium.soundMps;
  let dx = directionInEars[0], dy = directionInEars[1], dz = directionInEars[2];
  const dn = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dn > 1e-12) { dx /= dn; dy /= dn; dz /= dn; }
  else { dx = axes[6]!; dy = axes[7]!; dz = axes[8]!; }

  const localRight = dx * axes[0]! + dy * axes[1]! + dz * axes[2]!;
  const localUp = dx * axes[3]! + dy * axes[4]! + dz * axes[5]!;
  const localForward = dx * axes[6]! + dy * axes[7]! + dz * axes[8]!;
  out.localCoords[0] = localRight;
  out.localCoords[1] = localUp;
  out.localCoords[2] = localForward;

  out.shoulderDelayS[0] = 0;
  out.shoulderDelayS[1] = 0;
  out.shoulderGain[0] = 0;
  out.shoulderGain[1] = 0;
  out.biquadActive = 0;

  if (output === 'mono') {
    out.delayS[0] = 0;
    out.delayS[1] = 0;
    for (let b = 0; b < BANDS; b++) {
      out.bandLeft[b] = 1;
      out.bandRight[b] = 1;
    }
    return;
  }

  const clampedRight = localRight < -1 ? -1 : localRight > 1 ? 1 : localRight;
  if (output === 'stereo') {
    // source: Blumlein 1931 stereophonic constant-power panning + AB inter-channel delay
    const panAngle = 0.25 * Math.PI * (1 + clampedRight);
    const gainL = Math.cos(panAngle);
    const gainR = Math.sin(panAngle);
    const halfTimeS = soundMps > 0 ? (0.5 * body.earDistanceM * clampedRight) / soundMps : 0;
    out.delayS[0] = halfTimeS;
    out.delayS[1] = -halfTimeS;
    for (let b = 0; b < BANDS; b++) {
      out.bandLeft[b] = gainL;
      out.bandRight[b] = gainR;
    }
    return;
  }

  const earBack = body.earBackRad ?? 0;
  const cosBack = Math.cos(earBack);
  const sinBack = Math.sin(earBack);
  let cosRight = localRight * cosBack - localForward * sinBack;
  let cosLeft = -localRight * cosBack - localForward * sinBack;
  if (cosRight < -1) cosRight = -1; else if (cosRight > 1) cosRight = 1;
  if (cosLeft < -1) cosLeft = -1; else if (cosLeft > 1) cosLeft = 1;
  COSINES[0] = cosLeft;
  COSINES[1] = cosRight;
  sphereEarDelaysInto(body, distancesM, way, COSINES, medium, out.delayS);
  sphereMagnitudesInto(body, distancesM, way, COSINES, BAND_HZ, medium, out.bandLeft, out.bandRight);

  const pinna = body.pinna;
  const pinnaScale = pinna ? pinna.scale : 1;
  const pinnaDepth = pinna ? pinna.depth : 1;
  const pinnaFold = pinna ? pinna.fold : 1;
  const behind = localForward < 0 ? -localForward : 0;

  if (pinnaScale > 0 && pinnaFold > 0 && behind > 0) {
    for (let b = 6; b < BANDS; b++) {
      // source: Shaw 1974 JASA 56(6) outer-helix rear shadow above 3.5 kHz
      const rim = b === 6 ? 1 - 0.18 * Math.min(1.5, pinnaFold) * behind : 1 - 0.30 * Math.min(1.5, pinnaFold) * behind;
      const clampedRim = rim < 0.35 ? 0.35 : rim;
      out.bandLeft[b] = out.bandLeft[b]! * clampedRim;
      out.bandRight[b] = out.bandRight[b]! * clampedRim;
    }
  }

  const shoulder = body.shoulder ?? 0;
  if (shoulder > 0 && soundMps > 0 && body.headRadiusM > 0) {
    const shoulderOffsetM = 2.1 * body.headRadiusM;
    const sinElev = localUp < -0.7 ? -0.7 : localUp > 1 ? 1 : localUp;
    const extraDelayS = (shoulderOffsetM / soundMps) * (1 + sinElev);
    const elevFactor = localUp + 0.6 > 0 ? Math.min(1.3, localUp + 0.6) : 0;
    const leftExpose = 0.65 - 0.5 * clampedRight;
    const rightExpose = 0.65 + 0.5 * clampedRight;
    out.shoulderDelayS[0] = extraDelayS;
    out.shoulderDelayS[1] = extraDelayS;
    out.shoulderGain[0] = leftExpose > 0 ? shoulder * 0.18 * leftExpose * elevFactor : 0;
    out.shoulderGain[1] = rightExpose > 0 ? shoulder * 0.18 * rightExpose * elevFactor : 0;
  }

  if (pinnaScale > 0 && pinnaFold > 0 && soundMps > 0 && sampleRate >= 16000) {
    const clampedUp = localUp < -1 ? -1 : localUp > 1 ? 1 : localUp;
    const elevRad = Math.asin(clampedUp);
    let elevNorm = (elevRad + 0.7) / 1.85;
    if (elevNorm < 0) elevNorm = 0; else if (elevNorm > 1) elevNorm = 1;

    // source: Shaw 1997 / Iida et al. 2007 P1 quarter-wave concha cavum resonance (~20.4 mm -> ~4.2 kHz)
    const p1Db = 4.2 * pinnaFold * (1 - 0.25 * behind);
    const p1Amp = 10 ** (p1Db / 20);
    out.bandLeft[6] = out.bandLeft[6]! * p1Amp;
    out.bandRight[6] = out.bandRight[6]! * p1Amp;

    // source: Iida et al. 2007 Applied Acoustics 68(8) elevation-moving concha notches N1 and N2
    const rearShift = 1 + 0.08 * behind;
    const pathN1M = pinnaScale * Math.max(0.25, pinnaDepth) * (0.0295 - 0.0155 * elevNorm) * rearShift;
    const n1Hz = soundMps / (2 * pathN1M);
    const n2Hz = n1Hz * 1.47;

    const zenithFade = clampedUp > 0.5 ? 1 - 0.65 * (clampedUp - 0.5) * 2 : 1;
    const ipsiLeft = 0.55 + 0.45 * (cosLeft > 0 ? cosLeft : 0);
    const ipsiRight = 0.55 + 0.45 * (cosRight > 0 ? cosRight : 0);
    const n1BaseDb = -10.5 * pinnaFold * zenithFade;
    const n2BaseDb = -6.0 * pinnaFold * zenithFade;

    NOTCHES[N1] = n1Hz;
    NOTCHES[N1 + 1] = n1BaseDb * ipsiLeft;
    NOTCHES[N1 + 2] = n1BaseDb * ipsiRight;
    NOTCHES[N1 + 3] = 4.2;
    NOTCHES[N2] = n2Hz;
    NOTCHES[N2 + 1] = n2BaseDb * ipsiLeft;
    NOTCHES[N2 + 2] = n2BaseDb * ipsiRight;
    NOTCHES[N2 + 3] = 4.5;
    writePeakingBiquad(out.biquadLeft, 0, N1, 0, sampleRate);
    writePeakingBiquad(out.biquadLeft, 5, N2, 0, sampleRate);
    writePeakingBiquad(out.biquadRight, 0, N1, 1, sampleRate);
    writePeakingBiquad(out.biquadRight, 5, N2, 1, sampleRate);
    out.biquadActive = 1;
  }
}
