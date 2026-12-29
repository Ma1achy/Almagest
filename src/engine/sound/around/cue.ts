import { succeeded } from '../../../core/result';
import { byName } from '../../../core/random/chain';
import { deviceSound, type SoundWord } from '../../../makers/shared/sound/read-records';
import type { Moment } from '../../../universe/time/clock';
import type { SoundMake } from '../room/faces';

const click = (f: number, loud: number, long = 0.04): SoundWord[] => [{ what: 'click', f, loud, long, per: 1 }];
// source: PRIOR: the camera's own knocks and rings, by ear.
export const CUES = {
  down: click(1900, 0.5), up: click(2400, 0.35), detent: click(3100, 0.45), move: click(1400, 0.3), gauge: click(900, 0.3, 0.08),
  shutter: [{ what: 'thud', f: 300, loud: 0.9, long: 0.08, per: 1 }, { what: 'click', f: 2600, loud: 0.7, long: 0.05, per: 1 }],
  ok: [{ what: 'ring', f: 880, loud: 0.45, long: 0.5, per: 1 }], saved: [{ what: 'ring', f: 1175, loud: 0.45, long: 0.8, per: 1 }],
  start: [{ what: 'ring', f: 660, loud: 0.5, long: 1.6, per: 1 }], open: click(1200, 0.5, 0.12),
  back: [{ what: 'thud', f: 260, loud: 0.4, long: 0.12, per: 1 }], no: [{ what: 'thud', f: 130, loud: 0.8, long: 0.2, per: 1 }],
  motor: [{ what: 'thud', f: 110, loud: 0.5, long: 0.3, per: 1 }],
} as const satisfies Record<string, readonly SoundWord[]>;
export type CueName = keyof typeof CUES;

export function cueMake(name: CueName, at: Moment, seed: number) {
  const record = deviceSound(`cue-${name}`, CUES[name], 1);
  if (!record.ok) return record;
  const make: SoundMake = { law: record.value.id, record: record.value, seed: byName(seed, 'part', `cue ${name}`), numbers: {}, events: [{ at, kind: 'strike', energyOverMean: 1, seed: byName(seed, 'part', name) }] };
  return succeeded(make);
}
