import type { SoundEventKind } from '../events';
import { highestHz, type Making, type Numbers } from '../making';
import { REFERENCE_AIR, type SoundMedium } from '../wave/medium';
import { addNoise, shareOfPower } from '../wave/noise';
import { dipolePowerW, pascalAt1m, powerInW } from '../wave/power';
import { comesAndGoes } from '../schedule';
import { wandering, WANDER_SQUARE } from '../time';

export type Airflow = 'edge' | 'foliage' | 'hole' | 'turbulence';
// source: Strouhal 1878, Roshko 1954: eddies leave a round edge at 0.2 U / d.
export const STROUHAL = 0.2;
export const eddyHz = (speedMs: number, widthM: number): number => STROUHAL * speedMs / widthM;
// source: Kinsler and others, chapter 10: a pipe closed at one end, a quarter of a wave long.
export const holeHz = (medium: SoundMedium, depthM: number): number => medium.soundMps / (4 * depthM);

// source: Curle 1955, Proc. R. Soc. A 231, 505: a body in a stream sends p ~ rho U^3 / c, so U^6 in power; for leaves the exponent is that of the record.
export function flowPa(speedMs: number, medium: SoundMedium, numbers: Numbers): number {
  const { loudPa = 0, loudAtMs = 5, speedPower = 3, soundShare = 0 } = numbers, inW = powerInW(numbers);
  const { widthM, spanM, depthM, loadRms } = numbers;
  if (widthM !== undefined && spanM !== undefined && loadRms !== undefined) {
    // source: Curle 1955, fluctuating force from dynamic pressure on the exposed area.
    const forceN = 0.5 * medium.densityKgM3 * speedMs ** 2 * widthM * spanM * loadRms;
    const toneHz = depthM === undefined ? eddyHz(speedMs, widthM) : holeHz(medium, depthM);
    return pascalAt1m(dipolePowerW(forceN, toneHz, medium), medium);
  }
  if (inW !== undefined) return pascalAt1m(soundShare * inW, medium) * (speedMs / (numbers.speedMs ?? 5)) ** speedPower;
  return loudPa * medium.densityKgM3 / REFERENCE_AIR.densityKgM3 * REFERENCE_AIR.soundMps / medium.soundMps * (speedMs / loudAtMs) ** speedPower;
}

function shapeOf(flow: Airflow, { medium, numbers }: Making): (speedMs: number) => (freqHz: number) => number {
  const { widthM = 0.003, depthM = 0.35, sharpness = 3, peakHz } = numbers, bell = (f: number, at: number, wide: number) => 1 / (1 + ((f - at) / wide) ** 2);
  switch (flow) {
    case 'edge': return speed => { const at = eddyHz(speed, widthM); return f => 0.65 * bell(f, at, at / sharpness) + 0.35 * (f / at) ** 2 / (1 + (f / at) ** 3.67); };
    case 'foliage': { const at = peakHz ?? 2000; return () => f => (f / at) ** 1.6 / (1 + (f / at) ** 3.2); }
    case 'hole': { const at = holeHz(medium, depthM); return () => f => bell(f, at, at / sharpness) + 0.22 * bell(f, 3 * at, 3 * at / sharpness) + 0.08 / (1 + (f / at) ** 2); }
    case 'turbulence': return speed => { const at = peakHz ?? eddyHz(speed, widthM); return f => (f / at) ** 2 / (1 + (f / at) ** 3.7); };
  }
}

export function renderAirflow(m: Making, flow: Airflow, kind: SoundEventKind): void {
  const { speedMs = 5, gustShare = 0.2, gustS = 2.5 } = m.numbers;
  if (speedMs <= 0) return;
  const slow = wandering(m.seed, 'sound.gust-slow', gustS, m.sampleRateHz), quick = wandering(m.seed, 'sound.gust-quick', 0.37 * gustS, m.sampleRateHz);
  const top = highestHz(m.sampleRateHz), shape = shapeOf(flow, m);
  const { patchM, flutterShare = 0 } = m.numbers;
  // source: Taylor 1938 frozen turbulence, a patch passes in L/U. Normalize the wandering pressure to unit mean square.
  const flutter = patchM && wandering(m.seed, 'sound.flutter', patchM / speedMs, m.sampleRateHz);
  const balance = 1 / (1 + WANDER_SQUARE * flutterShare ** 2);
  addNoise(m, 'sound.airflow', middle => {
    const speed = speedMs * (1 + gustShare * (0.7 * slow(middle) + 0.3 * quick(middle))), power = flowPa(speed, m.medium, m.numbers) ** 2, at = shape(speed);
    const share = shareOfPower(f => f < top ? at(f) : 0, m.sampleRateHz);
    const rustle = flutter ? (1 + flutterShare * flutter(middle)) ** 2 * balance : 1;
    return f => power * rustle * share(f);
  }, comesAndGoes(m, kind));
}
