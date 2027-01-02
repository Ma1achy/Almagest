import type { SoundEventKind } from '../events';
import type { Making } from '../making';
import { highestHz } from '../making';
import { heardEvents, swell } from '../schedule';
import { TWO_PI } from '../time';
import { joulesPerPa2S } from '../wave/power';
import { bendingM2S } from './modes';

// source: Kirchhoff-Love thin plate, omega = B k². Stationary phase at x = 2 B k t gives omega = x² / (4 B t²).
// source: PRIOR: flat radiated energy per Hz between 40 Hz and the thin-plate limit k h = 1. Ignore fluid loading for the travelling pulse.
const LOW_HZ = 40;
export function renderFlexure(m: Making, kind: SoundEventKind): void {
  if (!m.struck) return;
  const { thicknessM = 0.05, alongM = 60, energyJ = 1, soundShare = 0 } = m.numbers;
  const bending = bendingM2S(m.struck, thicknessM), phaseS = alongM ** 2 / (4 * bending);
  const highHz = Math.min(highestHz(m.sampleRateHz), bending / (TWO_PI * thicknessM ** 2));
  if (highHz <= LOW_HZ) return;
  const firstS = Math.sqrt(phaseS / (TWO_PI * highHz)), lastS = Math.sqrt(phaseS / (TWO_PI * LOW_HZ));
  const perHz = energyJ * soundShare / ((highHz - LOW_HZ) * joulesPerPa2S(m.medium));
  for (const { startsAt, event } of heardEvents(m, kind, lastS)) {
    const from = Math.max(0, startsAt + Math.ceil(firstS * m.sampleRateHz));
    const to = Math.min(m.out.length, startsAt + Math.ceil(lastS * m.sampleRateHz));
    for (let i = from; i < to; i++) {
      const t = (i - startsAt) / m.sampleRateHz, phase = phaseS / t;
      const sweepHzPerS = phase / (Math.PI * t * t);
      const peakPa = Math.sqrt(2 * event.energyOverMean * perHz * sweepHzPerS);
      m.out[i]! += peakPa * Math.exp(-0.5 * m.struck.lossFactor * phase) * Math.sin(phase) * swell(t - firstS, lastS - firstS);
    }
  }
}
