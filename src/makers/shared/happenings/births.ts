import type { FormationEvent } from '../../../universe/births/types';
import { YEAR_S } from '../../../universe/time/clock';
import { overlaps, type Happening, type HappeningLaw } from './record';

const EVERY_S = 1e6 * YEAR_S;

export function formationHappenings(address: string, events: readonly FormationEvent[]): readonly Happening[] {
  return events.map(ev => ({ id: `${address}|birth:${ev.id}`, kind: 'formation', label: ev.label, start: ev.startMoment, peak: ev.peakMoment, end: ev.endMoment,
    strength: ev.strength, unit: ev.strengthUnit, why: ev.summary }));
}

export function formations(address: string, events: () => readonly FormationEvent[]): HappeningLaw {
  let told: readonly Happening[] | undefined;
  return { kind: 'formation', everyS: EVERY_S, between: span => ({ happenings: (told ??= formationHappenings(address, events())).filter(h => overlaps(h, span)), tooMany: [] }) };
}
