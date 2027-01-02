import { regular, scattered, type SoundEvent, type SoundEventKind } from './events';
import type { Making } from './making';
import { momentOf, sampleAt, samplesIn } from './time';

export function heardEvents(m: Making, kind: SoundEventKind, ringsS: number): { event: SoundEvent; startsAt: number }[] {
  const { numbers, seed, sampleRateHz, startSample } = m, { rateHz, periodS, phase = 0, jitter = 0 } = numbers;
  const beatSeed = m.pulseSeed ?? seed;
  const own = () => rateHz ? scattered(kind, rateHz, beatSeed, sampleRateHz) : periodS ? regular(kind, { periodS, phase, jitterShare: jitter }, beatSeed, sampleRateHz) : undefined;
  const events = m.events ?? own();
  if (!events) return [];
  const from = momentOf(startSample - samplesIn(ringsS, sampleRateHz), sampleRateHz), to = momentOf(startSample + BigInt(m.out.length), sampleRateHz);
  return events.eventsIn(from, to).map(event => ({ event, startsAt: Number(sampleAt(event.at, sampleRateHz) - startSample) }));
}

const EDGE_SHARE = 0.2, LONGEST_EDGE_S = 0.05;
export function swell(sinceS: number, lengthS: number): number {
  if (sinceS < 0 || sinceS >= lengthS) return 0;
  const edge = Math.min(LONGEST_EDGE_S, EDGE_SHARE * lengthS), near = Math.min(sinceS, lengthS - sinceS);
  return near >= edge ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * near / edge);
}

export function comesAndGoes(m: Making, kind: SoundEventKind, historyS = 0): ((sample: bigint) => number) | undefined {
  const { durationS, periodS = Infinity } = m.numbers;
  if (!durationS || !m.events && durationS >= periodS) return undefined;
  const { peakShare, rateHz } = m.numbers;
  const pulse = rateHz && Number.isFinite(periodS) ? { ...m, numbers: { ...m.numbers, rateHz: 0 } } : m;
  const begun = heardEvents(pulse, kind, durationS + historyS);
  return sample => {
    const i = Number(sample - m.startSample);
    let most = 0;
    for (const { startsAt, event } of begun) {
      const elapsedS = (i - startsAt) / m.sampleRateHz;
      if (elapsedS < 0 || elapsedS >= durationS) continue;
      if (!peakShare) most = Math.max(most, swell(elapsedS, durationS));
      else {
        // source: PRIOR: half a raised cosine on either side of peak load.
        const u = elapsedS / durationS;
        const rise = u < peakShare ? u / peakShare : (1 - u) / (1 - peakShare);
        most = Math.max(most, Math.sqrt(event.energyOverMean) * (0.5 - 0.5 * Math.cos(Math.PI * rise)));
      }
    }
    return most;
  };
}
