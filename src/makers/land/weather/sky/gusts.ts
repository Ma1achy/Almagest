import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { steps, window, type Moment } from '../../../../universe/time/clock';
import { clampValue, cross3, smoothRange, sphereNoiseWithGrad3, windowSeed } from '../math';
import type { WeatherWorld } from '../records';

// source: von Karman constant for turbulent boundary layers (Kaimal & Finnigan 1994)
const VON_KARMAN = 0.4;

export function surfaceDrag(
  speed10mMS: number,
  gravityMS2: number,
  kinematicViscosityM2S: number,
  landRoughnessM: number,
): { frictionSpeedMS: number; roughnessM: number } {
  // source: Charnock (1955) sea surface roughness z0 = 0.014 u*^2 / g + 0.11 nu / u* (planet-wind wind.ts)
  let uStar = 0.035 * speed10mMS + 1e-5;
  let z0 = landRoughnessM;
  for (let i = 0; i < 8; i++) {
    if (landRoughnessM <= 0) {
      z0 = Math.min(
        (0.014 * uStar * uStar) / gravityMS2 + (0.11 * kinematicViscosityM2S) / Math.max(uStar, 1e-5),
        0.0033,
      );
    }
    uStar = (VON_KARMAN * speed10mMS) / Math.log(10 / Math.max(z0, 1e-6) + 1);
  }
  return { frictionSpeedMS: uStar, roughnessM: z0 };
}

export function busingerDyerPsiM(altitudeM: number, invObukhovM: number): number {
  // source: Businger et al. (1971) & Dyer (1974) surface-layer stability correction
  const zeta = altitudeM * invObukhovM;
  if (zeta >= 0) return -5 * Math.min(zeta, 1);
  const x = (1 - 16 * Math.max(zeta, -5)) ** 0.25;
  return 2 * Math.log((1 + x) / 2) + Math.log((1 + x * x) / 2) - 2 * Math.atan(x) + Math.PI / 2;
}

export function boundaryLayerSpeedFactor(
  altitudeM: number,
  frictionSpeedMS: number,
  roughnessM: number,
  invObukhovM: number,
  mixedDepthM: number,
): number {
  const surfaceTop = Math.max(0.1 * mixedDepthM, 15);
  const evalAt = (z: number): number => {
    const y = Math.min(Math.max(z, roughnessM), surfaceTop);
    const logTerm = (frictionSpeedMS / VON_KARMAN)
      * Math.max(Math.log((y + roughnessM) / roughnessM) - busingerDyerPsiM(y, invObukhovM), 0);
    if (z <= surfaceTop) return logTerm;
    const q = Math.min((z - surfaceTop) / Math.max(mixedDepthM - surfaceTop, 10), 1);
    return logTerm + (frictionSpeedMS / VON_KARMAN) * 0.315 * (1 - (1 - q) * (1 - q));
  };
  const at10 = Math.max(evalAt(10), 1e-4);
  return evalAt(altitudeM) / at10;
}

export function kaimalBandVariance(lambdaLowM: number, lambdaHighM: number, altitudeM: number): number {
  // source: Kaimal et al. (1972) longitudinal turbulence spectrum integral (planet-wind wind.ts)
  const cdf = (wavelengthM: number) =>
    (105 / 33) * 1.5 * (1 - (1 + (33 * altitudeM) / Math.max(wavelengthM, 0.1)) ** (-2 / 3));
  return Math.max(0, cdf(lambdaLowM) - cdf(lambdaHighM));
}

// source: OURS, independent draws at adjacent fixed scales add in variance. Windows tied to local wind or wavelength slip further apart with the age of the clock.
export function lifeRungs(scale: number): readonly { readonly rung: number; readonly share: number }[] {
  const doublings = Math.log2(scale), rung = Math.floor(doublings), turn = smoothRange(0, 1, doublings - rung) * Math.PI / 2;
  return [{ rung, share: Math.cos(turn) }, { rung: rung + 1, share: Math.sin(turn) }].filter(({ share }) => share > 0);
}

export function turbulentGustAt(
  world: WeatherWorld,
  dir: Vector3,
  altitudeM: number,
  moment: Moment,
  meanVelMS: Vector3,
  frictionSpeedMS: number,
  invObukhovM: number,
  mixedDepthM: number,
  detailM: number,
  includeVertical: boolean,
): { gustMS: Vector3; unresolvedRmsMS: number } {
  const speed = Math.hypot(meanVelMS[0], meanVelMS[1], meanVelMS[2]);
  const safeZ = Math.max(altitudeM, 2);
  const heatFactor = invObukhovM < 0
    ? Math.cbrt(1 - (mixedDepthM * invObukhovM) / 24)
    : Math.max(0.55, 1 - 6 * invObukhovM);
  const aloftFade = smoothRange(mixedDepthM * 2.4, mixedDepthM * 0.85, altitudeM);

  let gx = 0;
  let gy = 0;
  let gz = 0;
  let unresolvedVar = 0;
  let wavelengthM = Math.max(2 * mixedDepthM, 400);
  const minLambda = Math.max(4, detailM * 0.5);
  const windRungs = lifeRungs(Math.max(speed, 1.5));

  for (let octave = 0; octave < 10 && wavelengthM > 4; octave++, wavelengthM *= 0.5) {
    const bandVar = frictionSpeedMS * frictionSpeedMS
      * (kaimalBandVariance(wavelengthM / 1.414, wavelengthM * 1.414, Math.min(safeZ, 0.1 * mixedDepthM)) + (octave < 2 ? 0.45 : 0))
      * heatFactor * heatFactor
      * (0.18 + 0.82 * aloftFade);
    const visible = smoothRange(1.5, 3.0, wavelengthM / Math.max(detailM, 0.2));
    if (visible < 1) unresolvedVar += (1 - visible * visible) * bandVar;
    if (visible <= 0 || wavelengthM < minLambda) continue;

    const freq = (world.radiusM + altitudeM) / wavelengthM;
    const sigma = Math.sqrt(bandVar);
    for (const length of lifeRungs(wavelengthM)) {
      for (const wind of windRungs) {
        const lifeS = clampValue((3 * 2 ** (length.rung - wind.rung)) / 0.12, 4, 3600);
        const lifeTicks = steps(lifeS);
        const halfTicks = lifeTicks >> 1n;

        for (let gen = 0; gen < 2; gen++) {
          const win = window(moment, lifeTicks, gen === 0 ? 0n : halfTicks);
          const weight = length.share * wind.share * Math.sin(Math.PI * win.share);
          if (weight < 1e-3) continue;
          const ageS = (win.share - 0.5) * lifeS;
          const shiftX = (meanVelMS[0] * ageS) / wavelengthM;
          const shiftY = (meanVelMS[1] * ageS) / wavelengthM;
          const shiftZ = (meanVelMS[2] * ageS) / wavelengthM;
          const px = dir[0] * freq - shiftX + 7.1 * octave;
          const py = dir[1] * freq - shiftY - 4.3 * octave;
          const pz = dir[2] * freq - shiftZ + 2.9 * gen;
          const seed = windowSeed(world.seed, `weather.gust.${octave}.${wind.rung}.${length.rung}`, win.number, gen);
          const sample = sphereNoiseWithGrad3(px, py, pz, seed);
          const curl = cross3(dir, sample.grad);
          const amp = (sigma * visible * weight) / 2.6;
          gx += curl[0] * amp;
          gy += curl[1] * amp;
          gz += curl[2] * amp;
          if (includeVertical) {
            const verticalAmp = 0.42 * sigma * visible * weight * smoothRange(0, 25, altitudeM) * sample.value;
            gx += dir[0] * verticalAmp;
            gy += dir[1] * verticalAmp;
            gz += dir[2] * verticalAmp;
          }
        }
      }
    }
  }

  return { gustMS: [gx, gy, gz], unresolvedRmsMS: Math.sqrt(Math.max(0, unresolvedVar)) };
}
