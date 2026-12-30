import { succeeded } from '../../core/result';
import { steps } from '../../universe/time/clock';
import type { SoundEvent } from '../../makers/shared/sound/events';
import { clapsOf } from '../../makers/shared/sound/laws/thunder';
import type { Numbers } from '../../makers/shared/sound/making';
import { causesOf, type SoundRecord } from '../../makers/shared/sound/records/form';
import type { SoundMedium } from '../../makers/shared/sound/wave/medium';

export function thunderAudition(record: SoundRecord, given: Numbers, medium: SoundMedium | null, seed: number) {
  if (!record.parts.some(part => part.law === 'thunder' && part.on === 'burst') || !medium) return succeeded(undefined);
  const causes = causesOf(record, given);
  if (!causes.ok) return causes;
  const { channelM, distanceM, energyJPerM } = causes.value;
  const event: SoundEvent = { at: 0n, kind: 'burst', energyOverMean: 1, seed };
  const claps = clapsOf({ channelM: channelM!, distanceM: distanceM!, energyJPerM: energyJPerM! }, medium, event.seed);
  const firstS = Math.min(...claps.map(clap => clap.delayS));
  return succeeded({ start: steps(firstS), events: [event] });
}
