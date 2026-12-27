// source: Keller edge-diffraction laws
import { computeCameraPixelScaleArcsec, computeEffectiveCollectingAreaM2, type PhysicalCameraConfig } from '../optics';
import { coronaRays } from './psf';

type V3 = [number, number, number];
export interface Wings {
  /** Shares of the light a pixel at r pixels: round r^-3, by channel. */
  round: V3;
  /** Rays both ways along (x, y), each channel's light a pixel's length at r: k / (r^2 + r0^2). */
  rays: { x: number; y: number; k: V3; r0: V3 }[];
  scatter: { amp: number; core: number; beta: number };
  corona: Float64Array | null;
}

const EDGE = 1 / (4 * Math.PI ** 2);

export function wingsOf(camera: PhysicalCameraConfig, wavelengthsUm: readonly number[], pixelScaleArcsec: number): Wings {
  const D = camera.apertureDiameterM, area = computeEffectiveCollectingAreaM2(camera) / D ** 2;
  const theta = [0, 1, 2].map(c => .206264806247 * (wavelengthsUm[c] || wavelengthsUm[1]!) / (D * pixelScaleArcsec)) as V3;
  const each = (f: (t: number) => number) => theta.map(f) as V3;
  const rays: Wings['rays'] = [];
  const straight = (length: number, nx: number, ny: number, width = 0) => rays.push({ x: nx, y: ny, k: each(t => length * t * EDGE / area),
    r0: each(t => width ? t / (Math.SQRT2 * Math.PI * width) : t) });
  let curved = 0;
  if (camera.apertureShape === 'hexagonal_18') {
    const side = 1.32 / Math.sqrt(3) / 6.5, gap = .007 / 6.5;
    for (const a of [30, 90, 150]) {
      const x = Math.cos(a * Math.PI / 180), y = Math.sin(a * Math.PI / 180);
      straight(12 * side, x, y);
      straight(24 * side, x, y, gap);
    }
  } else if (camera.apertureShape === 'gaia_rectangular') {
    straight(2 * .5 / 1.45, 1, 0);
    straight(2, 0, 1);
  } else curved = Math.PI * ((camera.outerPupilRatio ?? 1) + camera.centralObstructionRatio);
  for (const vane of camera.spiderVanes) {
    const b2 = (vane.offsetFrac ?? 0) ** 2, chord = (r: number) => Math.sqrt(Math.max(0, r * r - b2)), a = vane.angleDeg * Math.PI / 180;
    straight(2 * (chord(camera.outerPupilRatio ?? 1) - chord(camera.centralObstructionRatio)) * (vane.halfChord ? .5 : 1), -Math.sin(a), Math.cos(a), vane.widthFrac);
  }
  const core = camera.aureoleCorePx * computeCameraPixelScaleArcsec(camera) / pixelScaleArcsec, beta = camera.aureoleBeta ?? 2.45;
  return { round: each(t => curved * t * EDGE / Math.PI / area), rays,
    scatter: { amp: core > 0 ? camera.aureoleEnergyFrac * (beta - 1) / (Math.PI * core * core) : 0, core: Math.max(core, 1e-6), beta },
    corona: camera.detectorType === 'retina' && core > 0 ? coronaRays(core, theta[1]) : null };
}

export function wingAt(w: Wings, x: number, y: number, c: number): number {
  const r = Math.max(Math.hypot(x, y), .5), t = w.corona && (1 + Math.atan2(y, x) / (2 * Math.PI)) * w.corona.length;
  const speckle = t ? w.corona![Math.floor(t) % w.corona!.length]! : 1;
  let sum = w.round[c]! / r ** 3 + w.scatter.amp * (1 + (r / w.scatter.core) ** 2) ** -w.scatter.beta * (1 + (speckle - 1) * Math.min(1, r / w.scatter.core));
  for (const s of w.rays) {
    const half = Math.abs(s.x) + Math.abs(s.y);
    sum += Math.max(0, 1 - Math.abs(x * s.y - y * s.x) / half) / half * s.k[c]! / (r * r + s.r0[c]! ** 2);
  }
  return sum;
}

const ramp = (x: number, y: number, reach: number, width: number) => Math.min(1, Math.max(0, (Math.max(Math.abs(x), Math.abs(y)) - reach) / width + .5));

export function wingShare(w: Wings, reach: number, width: number, c: number): number {
  const STEP = .03, ANGLES = 16;
  let sum = 0;
  for (let r = .05; r < 1e6; r *= 1 + STEP) {
    const r2 = (r * (1 + STEP / 2)) ** 2 + width * width / 4, mid = r * (1 + STEP / 2), dr = r * STEP;
    let part = 0;
    for (let k = 0; k < ANGLES; k++) { const a = (k + .5) / ANGLES * Math.PI / 4; part += ramp(mid * Math.cos(a), mid * Math.sin(a), reach, width) / ANGLES; }
    sum += part * 2 * Math.PI * mid * dr * (w.round[c]! / r2 ** 1.5 + w.scatter.amp * (1 + r2 / w.scatter.core ** 2) ** -w.scatter.beta);
    for (const s of w.rays) sum += 2 * dr * ramp(mid * s.x, mid * s.y, reach, width) * s.k[c]! / (r2 + s.r0[c]! ** 2);
  }
  return sum;
}
