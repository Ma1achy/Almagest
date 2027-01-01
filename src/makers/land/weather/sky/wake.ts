import { fft1dStrided } from '../../../../core/math/fourier/fft';
import { clampValue, lerpValue } from '../math';
import { growGrain, type GrainField, type GrainSample } from './crest';
import { propagation } from './scorer';

function transform(real: Float64Array, imaginary: Float64Array, side: number, inverse: boolean) {
  for (let i = 0; i < side; i++) {
    fft1dStrided(real, imaginary, i * side, 1, side, inverse);
  }
  for (let i = 0; i < side; i++) {
    fft1dStrided(real, imaginary, i, side, side, inverse);
  }
}

// source: hold the incoming parcel mixing ratio fixed during ascent. The frost level moves with its partial pressure.
function streamline(field: GrainField, fraction: number): GrainField | undefined {
  const { crest, scaleM } = field;
  if (fraction === crest.gas.moleFraction) return field;
  if (fraction <= 0) return;
  const half = (field.surplusPa.length - 1) / 2;
  const deltaPa = (fraction - crest.gas.moleFraction) * crest.pressurePa;
  const surplusPa = field.surplusPa.map((excess, i) => excess + deltaPa * Math.exp((1 - i / half) * crest.liftM / scaleM));
  const wet = surplusPa.findIndex(p => p > 0);
  if (wet <= half) return;
  const rise = surplusPa[wet]! - surplusPa[wet - 1]!;
  const wetM = ((wet - surplusPa[wet]! / rise) / half - 1) * crest.liftM;
  const gas = { ...crest.gas, moleFraction: fraction };
  return { ...field, crest: { ...crest, gas }, wetM, surplusPa };
}

// source: Smith (1980), linear three-dimensional mountain waves, lower boundary displacement = topography.
// source: zero padding in frequency space for band-limited interpolation. Even extension at both terrain boundaries.
export function terrainWake(field: GrainField, heightM: Float64Array, spacingM: number, vapour?: Float64Array, refinement = 4) {
  const { eastMS, northMS, liftM } = field.crest;
  const speedMS = Math.hypot(eastMS, northMS);
  const side = Math.sqrt(heightM.length);
  if (heightM.every(height => height === heightM[0])) return;
  const size = 2 * side;
  const mirror = (i: number) => Math.min(i, size - 1 - i);
  const real = new Float64Array(size ** 2), imaginary = new Float64Array(size ** 2);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) real[j * size + i] = heightM[mirror(j) * side + mirror(i)]!;
  }
  transform(real, imaginary, size, false);
  const fine = size * refinement;
  const rise = new Float64Array(fine ** 2), quadrature = new Float64Array(fine ** 2);
  const unitRadM = 2 * Math.PI / (size * spacingM);
  const frequencyIndex = (i: number) => i < 0 ? fine + i : i;
  for (let j = 1 - side; j < side; j++) {
    // source: Gabor analytic signal along the wind, positive frequencies doubled to recover the local amplitude.
    for (let i = 1; i < side; i++) {
      const alongRadM = i * unitRadM, acrossRadM = j * unitRadM;
      const { phaseRad, transmission } = propagation(field.path,
        (alongRadM * eastMS - acrossRadM * northMS) / speedMS,
        (alongRadM * northMS + acrossRadM * eastMS) / speedMS);
      const at = ((j + size) % size) * size + (i + size) % size;
      const out = frequencyIndex(j) * fine + i;
      const amplitude = 2 * transmission * refinement ** 2 * field.gain;
      const cosine = amplitude * Math.cos(phaseRad), sine = amplitude * Math.sin(phaseRad);
      rise[out] = real[at]! * cosine - imaginary[at]! * sine;
      quadrature[out] = real[at]! * sine + imaginary[at]! * cosine;
    }
  }
  transform(rise, quadrature, fine, true);
  const width = side * refinement - 1;
  const stepM = spacingM / refinement;
  const samples: GrainSample[] = [];
  const { durationS } = field;
  const elapsedS = stepM / speedMS;
  const steps = clampValue(Math.ceil(32 * elapsedS / durationS), 1, 32);
  let covered = 0;
  for (let j = 1; j <= width; j++) {
    let row: GrainField | undefined = field;
    if (vapour) {
      const at = j * (vapour.length - 1) / (width + 1);
      const low = Math.floor(at);
      row = streamline(field, lerpValue(vapour[low]!, vapour[low + 1]!, at - low));
    }
    if (!row) {
      for (let i = 1; i <= width; i++) samples.push(clear);
      continue;
    }
    const { wetM, surplusPa } = row;
    let lastM = 0, previous: GrainSample | undefined;
    for (let i = 1; i <= width; i++) {
      // source: Lindzen (1981) limits wave amplitude at overturning, retaining the phase of the displacement.
      const index = j * fine + i;
      const amplitudeM = Math.hypot(rise[index]!, quadrature[index]!);
      const riseM = rise[index]! * (liftM / Math.max(liftM, amplitudeM));
      if (riseM > wetM || lastM > wetM || previous) {
        for (let k = 1; k <= steps; k++) {
          const zM = lerpValue(lastM, riseM, k / steps);
          const at = (zM / liftM + 1) * (surplusPa.length - 1) / 2;
          const low = Math.min(Math.floor(at), surplusPa.length - 2);
          const excessPa = lerpValue(surplusPa[low]!, surplusPa[low + 1]!, at - low);
          previous = growGrain(row, previous, zM, elapsedS / steps, excessPa);
        }
      }
      lastM = riseM;
      if (previous && previous.extinctionPerKm > 0 && previous.topM > previous.baseM) {
        samples.push(previous);
        covered++;
      } else {
        previous = undefined;
        samples.push(clear);
      }
    }
  }
  return covered ? { ...field, width, stepM, samples, cover: covered / samples.length } : undefined;
}

const clear: GrainSample = { radiusUm: 0, spread: 0, ageS: 0, massKgM3: 0, baseM: 0, topM: 0, extinctionPerKm: 0 };
