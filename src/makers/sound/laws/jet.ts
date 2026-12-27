import type { SoundEventKind } from '../events';
import { highestHz, type Making } from '../making';
import { impedance, REFERENCE_AIR, type SoundMedium } from '../wave/medium';
import { addNoise, shareOfPower } from '../wave/noise';
import { comesAndGoes } from '../schedule';
import { cyclesAt, TWO_PI, wandering } from '../time';

// source: Eldred 1971, NASA SP-8072: half a percent of the jet's power is sound; its spectrum peaks near 0.02 U / D and falls as f^-1.5.
const SOUND_SHARE = 0.005, PEAK = 0.02;
export const jetPeakHz = (exhaustMs: number, nozzleM: number): number => PEAK * exhaustMs / nozzleM;
export function jetPa(thrustN: number, exhaustMs: number, medium: SoundMedium): number {
  // source: PRIOR: in thinner air less of it, by density; in denser air no more than Eldred's share.
  const share = SOUND_SHARE * Math.min(1, medium.densityKgM3 / REFERENCE_AIR.densityKgM3);
  return Math.sqrt(0.5 * share * thrustN * exhaustMs * impedance(medium) / (4 * Math.PI));
}

export function renderJet(m: Making, kind: SoundEventKind): void {
  const { thrustN = 0, exhaustMs = 3000, nozzleM = 1, throttle = 1, pumpHz = 0, pumpShare = 0.05, phase = 0 } = m.numbers, loud = jetPa(thrustN * throttle, exhaustMs, m.medium), top = highestHz(m.sampleRateHz);
  if (loud === 0) return;
  const peak = jetPeakHz(exhaustMs, nozzleM), share = shareOfPower(f => f < top ? (f / peak) ** 2 / (1 + (f / peak) ** 3.5) : 0, m.sampleRateHz);
  const flutters = wandering(m.seed, 'sound.jet-flutter', 0.18, m.sampleRateHz), gate = comesAndGoes(m, kind);
  addNoise(m, 'sound.jet', middle => { const power = (loud * (1 + 0.16 * flutters(middle))) ** 2; return f => power * share(f); }, gate);
  if (pumpHz <= 0 || pumpHz >= top / 2) return;
  const cycles = cyclesAt(pumpHz * (0.65 + 0.35 * throttle), m.sampleRateHz, phase);
  for (let i = 0; i < m.out.length; i++) {
    const sample = m.startSample + BigInt(i), turn = TWO_PI * cycles(sample);
    m.out[i]! += pumpShare * loud * (gate?.(sample) ?? 1) * (Math.sin(turn) + 0.35 * Math.sin(2 * turn));
  }
}
