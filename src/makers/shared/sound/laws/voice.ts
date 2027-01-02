import { holeHz } from './airflow';
import type { SoundEventKind } from '../events';
import { highestHz, type Making } from '../making';
import { samePower, type SoundMedium } from '../wave/medium';
import { addNoise, shareOfPower } from '../wave/noise';
import { heardEvents, swell } from '../schedule';
import { drawFour, TWO_PI } from '../time';

const TISSUE_KG_M3 = 1040;
// source: Titze 1994, Principles of Voice Production, eq. 8.1: folds as strings, sqrt(stress / density) / (2 L).
export const foldsHz = (foldM: number, stressPa: number): number => Math.sqrt(stressPa / TISSUE_KG_M3) / (2 * foldM);
export type Vowel = { readonly open: number; readonly front: number };
// source: Fant 1960, Acoustic Theory of Speech Production: an even tube, closed at the folds, (2 n - 1) c / (4 L); how a mouth moves the first three is ours.
export function formantsHz(tractM: number, medium: SoundMedium, { open, front }: Vowel): readonly number[] {
  const quarter = holeHz(medium, tractM);
  return [quarter * (0.72 + 0.56 * open), 3 * quarter * (0.78 + 0.44 * front), 5 * quarter * (0.88 + 0.12 * front), 7 * quarter];
}
// source: a grown person of 70 kg has folds of 15 mm and a tract of 17 cm (Titze 1994); lengths go as the cube root of mass, calls as its fourth root (Fletcher 2004, JASA 115, 1895).
export function voiceOfBody(massKg: number): { foldM: number; tractM: number; stressPa: number; callS: number } {
  const larger = massKg / 70, longer = Math.cbrt(larger);
  return { foldM: 0.015 * longer, tractM: 0.17 * longer, stressPa: 18000 * larger ** -0.12, callS: 0.35 * larger ** 0.25 };
}
export function tractAnswers(freqHz: number, formants: readonly number[]): number {
  return formants.reduce((gain, at, i) => { const wide = Math.max(35, 0.09 * at * (1 + 0.15 * i)); return gain * at * at / Math.hypot(at * at - freqHz * freqHz, freqHz * wide); }, 1);
}

const MOST_HARMONICS = 36, LONGEST = 1.15;
export function renderVoice(m: Making, kind: SoundEventKind): void {
  const { bodyKg = 70, breath = 0.18, open = 0.5, front = 0.5, glide = -0.12, loudPa = 0 } = m.numbers, body = voiceOfBody(bodyKg), { foldM = body.foldM, tractM = body.tractM, temper = 0.5, stressPa = body.stressPa, callS = body.callS } = m.numbers;
  // source: PRIOR: an octave of pitch between resting and excited folds, from a fourfold range of stress.
  const top = highestHz(m.sampleRateHz), loud = loudPa * samePower(m.medium);
  const pitch = foldsHz(foldM, stressPa * 4 ** (temper - 0.5));
  const calls = heardEvents(m, kind, LONGEST * callS).map(({ event, startsAt }) => { const [length, high, mouth] = drawFour(event.seed, 'sound.call', 0n); return { event, startsAt, high, mouth, lengthS: callS * (0.85 + 0.3 * length) }; });
  for (const { event, startsAt, high, mouth, lengthS } of calls) {
    const called = pitch * (0.94 + 0.12 * high), formants = formantsHz(tractM, m.medium, { open: open + (mouth - 0.5) * 0.15, front }), parts: number[] = [];
    // source: PRIOR: breath pressure peaks mid-call. Integrate a half sine in frequency for the phase.
    const arc = temper * (mouth - 0.5) * 0.5, limitHz = top / (1 + Math.max(0, glide) + Math.max(0, arc));
    for (let k = 1; k <= MOST_HARMONICS && k * called < limitHz; k++) parts.push(k ** -1.55 * k * called / (k * called + 120) * tractAnswers(k * called, formants));
    if (!parts.length) continue;
    const all = Math.hypot(...parts) / Math.SQRT2, size = loud * Math.sqrt((1 - 0.7 * breath) * event.energyOverMean) / all;
    const from = Math.max(0, startsAt), to = Math.min(m.out.length, startsAt + Math.floor(lengthS * m.sampleRateHz));
    for (let i = from; i < to; i++) {
      const t = (i - startsAt) / m.sampleRateHz, turn = TWO_PI * called * (t + 0.5 * glide * t * t / lengthS + arc * lengthS / Math.PI * (1 - Math.cos(Math.PI * t / lengthS)));
      let sum = 0;
      for (let k = 0; k < parts.length; k++) sum += parts[k]! * Math.sin((k + 1) * turn);
      m.out[i]! += size * swell(t, lengthS) * sum;
    }
  }
  if (!calls.length) return;
  const formants = formantsHz(tractM, m.medium, { open, front }), share = shareOfPower(f => f < top ? (tractAnswers(f, formants) * f / (f + 400)) ** 2 : 0, m.sampleRateHz), power = (f: number) => (0.55 * breath * loud) ** 2 * share(f);
  addNoise(m, 'sound.breath', () => power, sample => calls.reduce((most, c) => Math.max(most, swell((Number(sample - m.startSample) - c.startsAt) / m.sampleRateHz, c.lengthS)), 0));
}
