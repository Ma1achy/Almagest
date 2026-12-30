import { BAND_HZ } from './bands';
import { decibels, loudestHz, middleHz, spectrumOf } from './spectrum';

// source: coefficient of variation of successive 100 ms RMS pressures, population standard deviation.
function modulation(pressurePa: Float32Array, rateHz: number): number | null {
  const size = Math.round(rateHz / 10);
  let mean = 0, squares = 0, n = 0;
  for (let i = 0; i + size <= pressurePa.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += pressurePa[j]! ** 2;
    const rms = Math.sqrt(sum / size), delta = rms - mean;
    mean += delta / ++n;
    squares += delta * (rms - mean);
  }
  return n < 2 || mean === 0 ? null : Math.sqrt(squares / n) / mean;
}

export function pressureProfile(pressurePa: Float32Array, rateHz: number, referencePa: number) {
  const seen = spectrumOf(pressurePa, rateHz);
  const loud = (power: number) => power > 0 ? decibels(power, referencePa) : null;
  const bandsDb = seen.bandsPa2.map(loud);
  // source: least squares over 250 Hz to 4 kHz, octave indices centred at 1 kHz.
  const fit = bandsDb.slice(2, 7);
  const slopeDbPerOctave = fit.every(value => value !== null)
    ? fit.reduce((sum, db, i) => sum + (i - 2) * db, 0) / 10 : null;
  return {
    referencePa, loudnessDb: loud(seen.powerPa2), rmsPa: Math.sqrt(seen.powerPa2),
    loudestHz: seen.powerPa2 > 0 ? loudestHz(seen) : null, middleHz: seen.powerPa2 > 0 ? middleHz(seen) : null,
    bandHz: BAND_HZ, bandsDb, slopeDbPerOctave, modulation100ms: modulation(pressurePa, rateHz),
  };
}
