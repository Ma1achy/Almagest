import type { PhysicalCameraConfig } from '../../../../run/config/camera';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../run/config/physical-cameras.gen';

function aaStep(signedDist: number, aaWidth: number): number {
  const t = 0.5 - signedDist / Math.max(aaWidth, 1e-6);
  if (t <= 0.0) return 0.0;
  if (t >= 1.0) return 1.0;
  return t * t * (3.0 - 2.0 * t);
}

function sdHexagon(x: number, y: number, a: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  return Math.max(ay, 0.86602540378 * ax + 0.5 * ay) - a;
}

// source: Biretta ISR 2014-10
export const HST_PAD_RADIUS = .065;
const HST_PADS = [[.8921, 0], [-.4615, .7555], [-.4564, -.7606]].map(
  ([x, y]) => [(x! - y!) * Math.SQRT1_2, (x! + y!) * Math.SQRT1_2] as const,
);

// McElwain et al. (2023), projected onto the nominal 6.5 m pupil scale.
const JWST_FLAT_M = 1.32;
const JWST_GAP_M = .007;
const JWST_18_HEX_CENTRES: ReadonlyArray<[number, number]> = (() => {
  const out: [number, number][] = [];
  const pitch = (JWST_FLAT_M + JWST_GAP_M) / 3.25;
  const e1x = pitch;
  const e1y = 0.0;
  const e2x = 0.5 * pitch;
  const e2y = 0.86602540378 * pitch;
  for (let q = -2; q <= 2; q++) {
    for (let s = -2; s <= 2; s++) {
      const ring = Math.max(Math.abs(q), Math.abs(s), Math.abs(q + s));
      if (ring === 0 || ring > 2) continue;
      const cx = q * e1x + s * e2x;
      const cy = q * e1y + s * e2y;
      out.push([cy, cx]);
    }
  }
  return out;
})();

export function evaluatePupilSample(
  cam: Pick<
    PhysicalCameraConfig,
    | 'apertureShape'
    | 'apertureDiameterM'
    | 'centralObstructionRatio'
    | 'spiderVanes'
    | 'mirrorPadCount' | 'outerPupilRatio'
    | 'wavefrontRmsNm'
  > & Partial<Pick<PhysicalCameraConfig, 'detectorType'>>,
  uxM: number,
  uyM: number,
  duM: number,
): { amp: number; opdUm: number } {
  const d = Math.max(cam.apertureDiameterM, 1e-5);
  const rMax = 0.5 * d;
  const nx = uxM / rMax;
  const ny = uyM / rMax;
  const rNorm = Math.hypot(nx, ny);
  const aaNorm = Math.max(duM / rMax, 1e-4);

  if (rNorm > 1.08 + aaNorm) {
    return { amp: 0.0, opdUm: 0.0 };
  }

  let amp = 0.0;
  if (cam.apertureShape === 'gaia_rectangular') {
    amp = aaStep(Math.abs(nx) - 1, aaNorm) * aaStep(Math.abs(ny) - .5 / 1.45, aaNorm);
  } else if (cam.apertureShape === 'hexagonal_18') {
    const segApothem = JWST_FLAT_M / 6.5;
    let bestSd = 1e9;
    for (let i = 0; i < JWST_18_HEX_CENTRES.length; i++) {
      const c = JWST_18_HEX_CENTRES[i]!;
      const sd = sdHexagon(nx - c[0], ny - c[1], segApothem);
      if (sd < bestSd) bestSd = sd;
    }
    amp = aaStep(bestSd, aaNorm);
  } else {
    const outerCov = aaStep(rNorm - (cam.outerPupilRatio ?? 1), aaNorm);
    const eps = Math.min(Math.max(cam.centralObstructionRatio, 0.0), 0.92);
    let distance = rNorm;
    if (cam.apertureShape === 'megaprime') {
      const along = (nx + ny) * Math.SQRT1_2;
      const nearest = Math.max(0, Math.min(.30 / 1.79, along));
      distance = Math.hypot(along - nearest, (nx - ny) * Math.SQRT1_2);
    }
    const innerPass = eps > 1e-4 ? aaStep(eps - distance, aaNorm) : 1.0;
    amp = outerCov * innerPass;
  }

  if (amp <= 1e-5) {
    return { amp: 0.0, opdUm: 0.0 };
  }

  // source: Stiles-Crawford effect (PMID 8350150)
  if (cam.detectorType === 'retina')
    amp *= 10 ** (-.5 * .05 * (rNorm * rMax * 1000) ** 2);

  for (let i = 0; i < cam.spiderVanes.length; i++) {
    const v = cam.spiderVanes[i]!;
    const th = (v.angleDeg * Math.PI) / 180.0;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    const off = v.offsetFrac ?? 0.0;
    const along = nx * ct + ny * st;
    const perp = -nx * st + ny * ct - off;
    const halfW = v.widthFrac;
    if (v.halfChord && along < -0.05) {
      continue;
    }
    const overlap = Math.max(
      0.0,
      Math.min(perp + 0.5 * aaNorm, halfW) - Math.max(perp - 0.5 * aaNorm, -halfW),
    );
    const vanePass = Math.max(0, 1 - overlap / aaNorm);
    amp *= vanePass;
    if (amp <= 1e-5) {
      return { amp: 0.0, opdUm: 0.0 };
    }
  }

  for (let k = 0; k < cam.mirrorPadCount && k < HST_PADS.length; k++) {
    const [px, py] = HST_PADS[k]!;
    amp *= aaStep(HST_PAD_RADIUS - Math.hypot(nx - px, ny - py), aaNorm);
  }

  let opdUm = 0.0;
  if (cam.wavefrontRmsNm > 0.1) {
    const rmsUm = cam.wavefrontRmsNm * 1e-3;
    const r2 = Math.min(rNorm * rNorm, 1.0);
    if (cam.detectorType === 'retina') {
      // source: Thibos et al. (PMID 12358314); Salmon & van de Pol (PMID 17137985)
      // source: Xu (PMID 31044967)
      const c40 = Math.min(rmsUm, .13 * (d / .006) ** 4);
      return { amp, opdUm: 6 * Math.sqrt(5) * c40 * r2 * r2 };
    }
    const phi = Math.atan2(ny, nx);
    const zDefocus = Math.sqrt(3.0) * (2.0 * r2 - 1.0);
    const zSpherical = Math.sqrt(5.0) * (6.0 * r2 * r2 - 6.0 * r2 + 1.0);
    const zTrefoil = Math.sqrt(8.0) * rNorm * r2 * Math.cos(3.0 * phi);
    opdUm = rmsUm * (0.55 * zDefocus + 0.58 * zSpherical + 0.35 * zTrefoil);
  }

  return { amp, opdUm };
}

export function pupilPhaseScale(cam: PhysicalCameraConfig): number {
  if (cam.detectorType === 'retina' || cam.wavefrontRmsNm <= .1) return 1;
  const n = 256;
  const step = 1.1 * cam.apertureDiameterM / n;
  let weight = 0, sum = 0, second = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const { amp, opdUm } = evaluatePupilSample(cam,
        (x + .5 - n / 2) * step, (y + .5 - n / 2) * step, step);
      const w = amp * amp;
      weight += w;
      sum += w * opdUm;
      second += w * opdUm ** 2;
    }
  }
  const variance = second / weight - (sum / weight) ** 2;
  return variance > 0 ? cam.wavefrontRmsNm * .001 / Math.sqrt(variance) : 1;
}

// source: pupil area scales as the square of the aperture diameter
export function computeEffectiveCollectingAreaM2(
  cam: Pick<
    PhysicalCameraConfig,
    'apertureShape' | 'apertureDiameterM' | 'centralObstructionRatio' | 'spiderVanes' | 'mirrorPadCount' | 'outerPupilRatio' | 'collectingAreaM2' | 'presetId'
  >,
): number {
  const d = Math.max(cam.apertureDiameterM, 1e-5);
  const r = 0.5 * d;
  const eps = Math.min(Math.max(cam.centralObstructionRatio, 0.0), 0.92);
  if (cam.collectingAreaM2) return cam.collectingAreaM2 * (d / PHYSICAL_CAMERA_PRESETS[cam.presetId].apertureDiameterM) ** 2;
  if (cam.apertureShape === 'hexagonal_18') return 25.4 * (d / 6.5) ** 2;
  // source: Gaia mission §3.3.1
  if (cam.apertureShape === 'gaia_rectangular') return d ** 2 * (.5 / 1.45);
  if (cam.apertureShape === 'megaprime') return 8.0216 * (d / 3.58) ** 2;
  const outer = cam.outerPupilRatio ?? 1;
  const fillShape = outer ** 2 - eps ** 2;
  let vaneAreaFrac = 0;
  for (const v of cam.spiderVanes) {
    const b2 = (v.offsetFrac ?? 0) ** 2;
    const length = Math.sqrt(Math.max(0, outer ** 2 - b2)) - Math.sqrt(Math.max(0, eps ** 2 - b2));
    vaneAreaFrac += (v.halfChord ? 2 : 4) * length * v.widthFrac / Math.PI;
  }
  const padFrac = cam.mirrorPadCount * HST_PAD_RADIUS ** 2;
  const netFill = Math.max(fillShape - vaneAreaFrac - padFrac, 0.05);
  return Math.PI * r * r * netFill;
}
