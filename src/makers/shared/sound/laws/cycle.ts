import type { SoundEventKind } from '../events';
import { highestHz, type Making } from '../making';
import { REFERENCE_AIR, samePower } from '../wave/medium';
import { addNoise, shareOfPower } from '../wave/noise';
import { pascalAt1m, powerInW, wingPowerW } from '../wave/power';
import { comesAndGoes } from '../schedule';
import { cyclesAt, TWO_PI, wandering } from '../time';

const MOST_OVERTONES = 16;
export const firingHz = (turnsPerMinute: number, firingsPerTurn: number): number => turnsPerMinute / 60 * firingsPerTurn;

export function renderCycle(m: Making, kind: SoundEventKind): void {
  const { pitchHz, turnsPerMinute = 1800, firingsPerTurn = 2, throttle = 1, overtones = 8, overtoneSlope = 1.25, ringsAtHz = 140, ringsInSolid = 0, sharpness = 3, rumbleShare = 0.25, loudPa = 0, phase = 0, liftKg, gravityMs2 } = m.numbers;
  if (throttle <= 0) return;
  const top = highestHz(m.sampleRateHz), pitch = pitchHz ?? firingHz(turnsPerMinute, firingsPerTurn), rings = ringsInSolid ? ringsAtHz : ringsAtHz * m.medium.soundMps / REFERENCE_AIR.soundMps;
  const workW = powerInW(m.numbers);
  const watts = liftKg !== undefined ? wingPowerW(liftKg, pitch, m.medium, gravityMs2)
    : workW === undefined ? undefined : workW * (m.numbers.soundShare ?? 0);
  const loud = throttle * (watts === undefined ? loudPa * samePower(m.medium) : pascalAt1m(watts, m.medium));
  const loudness = comesAndGoes(m, kind);
  // source: response of one damped swing, 1 / sqrt((1 - r^2)^2 + (r / Q)^2).
  const answers = (f: number) => 1 / Math.hypot(1 - (f / rings) ** 2, f / rings / sharpness);
  const parts = Array.from({ length: Math.min(MOST_OVERTONES, overtones) }, (_, i) => i + 1).filter(k => k * pitch < top).map(k => (0.4 + 0.6 * answers(k * pitch)) / k ** overtoneSlope), all = Math.hypot(...parts) / Math.SQRT2;
  // source: the dipole gives the first two tones, at the beat and twice it; the record's shape gives the ones above them.
  const heard = liftKg === undefined || !parts.length ? loud : loud * all / (Math.hypot(parts[0]!, parts[1] ?? 0) / Math.SQRT2);
  if (!parts.length) return;
  const cycles = cyclesAt(pitch, m.sampleRateHz, phase), load = wandering(m.seed, 'sound.engine-load', 0.9, m.sampleRateHz);
  for (let i = 0; i < m.out.length; i++) {
    const sample = m.startSample + BigInt(i), gate = loudness ? loudness(sample) : 1;
    if (gate === 0) continue;
    // source: PRIOR: torsional phase error in turns follows fluctuations in shaft load.
    const turn = TWO_PI * (cycles(sample) + (m.numbers.runoutTurns ?? 0) * load(sample));
    let sum = 0;
    for (let k = 0; k < parts.length; k++) sum += parts[k]! * Math.sin((k + 1) * turn);
    m.out[i]! += heard / all * gate * (1 + 0.06 * load(sample)) * sum;
  }
  const share = shareOfPower(f => f < top ? f / rings / (1 + (f / rings) ** 3) : 0, m.sampleRateHz), power = (f: number) => (heard * rumbleShare) ** 2 * share(f);
  addNoise(m, 'sound.engine-rumble', () => power, loudness);
}
