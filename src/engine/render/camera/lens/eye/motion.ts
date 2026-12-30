import { Dice } from '../../../../../core/random/dice';
import type { Seconds, UnitInterval } from '../../../../../core/units';
import type { EyeRecord, EyeState } from './record';

// source: Kwon et al. (2013) PMC4043155, 25 people, voluntary blinks: closing 76 ms (peak 243 mm/s), 97 % open again 299 ms after the start (peak opening 157 mm/s).
const CLOSING_S = 0.076;
const HELD_S = 0.02;
const OPENING_PER_S = 36;
const OPEN_AGAIN_S = 0.6;
// source: Bentivoglio et al. (1997), 17 blinks a minute in silent straight gaze, quoted in PMC10377809. The share of half blinks and the spread of the pauses are ESTIMATES.
const PAUSE_S = 60 / 17;
const HALF_BLINKS = 0.15;
// source: ESTIMATE: tremor of a held squint, 8 to 12 Hz as physiological tremor
const TREMBLE_HZ = [8.3, 9.9, 11.8] as const;
const TREMBLE_SHARE = 0.006;

export function lidDuringBlink(sinceS: Seconds): UnitInterval {
  if (sinceS <= 0) return 0;
  if (sinceS < CLOSING_S) { const x = sinceS / CLOSING_S; return x * x * (3 - 2 * x); }
  const opening = Math.max(0, sinceS - CLOSING_S - HELD_S) * OPENING_PER_S;
  return (1 + opening) * Math.exp(-opening);
}

function blinkNumber(eye: EyeRecord, k: number) {
  const dice = new Dice(eye.seed, 0xb11c, k >>> 0);
  return { startS: (k + 0.75 * dice.one()) * PAUSE_S, depth: dice.one() < HALF_BLINKS ? 0.35 + 0.35 * dice.one() : 1 };
}

export interface EyeMoment extends EyeState { readonly tearAgeS: Seconds }

export function eyeAt(eye: EyeRecord, state: EyeState): EyeMoment {
  let shut = state.shut, tearAgeS = 2;
  if (state.blinks) {
    const slot = Math.floor(state.momentS / PAUSE_S);
    for (const k of [slot, slot - 1]) {
      const { startS, depth } = blinkNumber(eye, k);
      const since = state.momentS - startS;
      if (since < 0) continue;
      if (since < OPEN_AGAIN_S) shut = Math.max(shut, depth * lidDuringBlink(since));
      tearAgeS = since;
      break;
    }
  }
  const tremble = TREMBLE_HZ.reduce((sum, hertz, i) => sum + Math.sin(2 * Math.PI * hertz * state.momentS + i * 1.9 + eye.seed), 0) / 3;
  const effort = state.squint * (1 - state.squint * 0.5) * (state.blinks ? 1 : 0);
  return { ...state, shut, squint: Math.min(1, Math.max(0, state.squint + TREMBLE_SHARE * effort * tremble)), tearAgeS };
}

// source: tear film break-up after some 10 s, PMC10377809. The roughness of the film and its growth are ESTIMATES.
export const tearRoughnessUm = (ageS: Seconds) => 0.018 + 0.05 * Math.exp(-ageS / 0.4) + 0.16 * (1 - Math.exp(-Math.max(0, ageS - 5) / 8));

export const TEAR_WAVES = 10;
export function tearWaves(eye: EyeRecord, ageS: Seconds): Float32Array {
  const dice = new Dice(eye.seed, 0x7ea5);
  const each = tearRoughnessUm(ageS) * Math.sqrt(2 / TEAR_WAVES);
  const waves = new Float32Array(TEAR_WAVES * 4);
  for (let i = 0; i < TEAR_WAVES; i++) {
    const perMm = (2 * Math.PI) / (0.7 + 1.8 * dice.one());
    const turn = Math.PI * dice.one();
    waves.set([perMm * Math.cos(turn), perMm * Math.sin(turn) * 0.6, 2 * Math.PI * dice.one(), each], i * 4);
  }
  return waves;
}
