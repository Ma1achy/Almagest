import type { SoundEventKind } from '../events';
import { addJolt, contactS, joltPa, pushAt } from '../contact';
import { highestHz, type Making } from '../making';
import { FRICTION_SOUND_SHARE, joulesPerPa2S, powerInW } from '../wave/power';
import { comesAndGoes } from '../schedule';
import { drawFour, floorDiv, samplesIn, TWO_PI, wandering, WANDER_SQUARE } from '../time';
import { modesOf, tunedTo } from './modes';

const MOST_SLIPS_HZ = 450, LEAST_DECAY = 20, RING_S = 0.35, LEAST_SAMPLES = 3;
// source: mean of (0.35 + 1.3 u)^2 for an even draw u, times 0.65^2 + 0.35^2 26 / 105 for the slow change of pressure.
const MEAN_STRENGTH_SQUARE = (1 + 1.3 ** 2 / 12) * (0.65 ** 2 + 0.35 ** 2 * WANDER_SQUARE);

// source: Akay 2002, Acoustics of friction, JASA 111, 1525; van den Doel, Kry and Pai 2001, FoleyAutomatic: small knocks at the rate the bumps go by.
export function renderFriction(m: Making, rolls: boolean, kind: SoundEventKind): void {
  const { struck, striker, numbers, sampleRateHz, seed, startSample } = m;
  if (!struck) return;
  const { sizeM = 0.2, thicknessM = 0.03, beddingLoss = 0, speedMs = 0.3, soundShare = FRICTION_SOUND_SHARE, touchM2 = 0.01, pitchHz, bodyK, heldNsM } = numbers;
  const bumpM = Math.hypot(struck.asperityM, striker?.asperityM ?? 0), passesHz = speedMs / bumpM, slipsHz = Math.min(MOST_SLIPS_HZ, passesHz);
  const loudness = comesAndGoes(m, kind);
  const body = { solid: struck, shape: m.shape === 'ground' ? 'sphere' as const : m.shape, sizeM, thicknessM, tensionNm: 0, beddingLoss, warmthK: bodyK, heldNsM }, modes = modesOf(pitchHz ? tunedTo(pitchHz, body) : body, m.medium, 4).filter(x => x.freqHz < highestHz(sampleRateHz));
  // source: the grains under the touching face knock on each other at the speed of the slide, as many as it covers, and keep no step: their powers add.
  const grainKg = struck.densityKgM3 * Math.PI / 6 * bumpM ** 3, knockS = contactS({ struck, striker: struck, strikerKg: grainKg, radiusM: bumpM / 2, speedMs }), grains = Math.max(1, touchM2 / bumpM ** 2) * passesHz / slipsHz;
  const jolt = joltPa(m.medium, bumpM / 2, speedMs, knockS), loosePa = jolt * Math.sqrt(struck.looseShare * grains);
  // source: a turn of a sine sampled at its start and half way is nothing at both, so a push of fewer than three samples is not held by them: its sound lies above the clock.
  const hissPa = knockS * sampleRateHz < LEAST_SAMPLES ? 0 : jolt * Math.sqrt(grains);
  const ringsPa = modes.map(x => grainKg * speedMs * Math.sqrt(grains) * x.pressurePerPush * pushAt(x.freqHz, 1 / passesHz));
  // source: energy of a damped swing of peak A and decay d is A^2 / (4 d), of one turn of a sine of length T it is A^2 T / 2. Both come of the same knock, so their shares are these.
  const unscaled = modes.reduce((sum, x, k) => sum + ringsPa[k]! ** 2 / (4 * Math.max(x.decayPerS, LEAST_DECAY)), 0.5 * hissPa ** 2 * knockS);
  const knockJ = (1 - struck.looseShare) * soundShare * powerInW(numbers, true)! / slipsHz, scale = unscaled > 0 ? Math.sqrt(knockJ / (joulesPerPa2S(m.medium) * unscaled * MEAN_STRENGTH_SQUARE)) : 0;
  const cell = samplesIn(1 / slipsHz, sampleRateHz), rings = samplesIn(RING_S, sampleRateHz), tension = wandering(seed, 'sound.friction-tension', 0.35, sampleRateHz);
  const last = floorDiv(startSample + BigInt(m.out.length), cell);
  for (let c = floorDiv(startSample - rings, cell) - 1n; c <= last; c++) {
    const [when, size, pitch] = drawFour(seed, 'sound.friction', c), uneven = rolls ? 0.85 : 0.35;
    const at = c * cell + BigInt(Math.floor((0.5 + (when - 0.5) * uneven) * Number(cell))), startsAt = Number(at - startSample);
    const strength = (loudness?.(at) ?? 1) * (0.65 + 0.35 * tension(at)) * (0.35 + 1.3 * size), knock = scale * strength;
    if (strength === 0) continue;
    addJolt(m.out, startsAt, knockS * sampleRateHz, loosePa * strength + hissPa * knock);
    if (knock === 0) continue;
    modes.forEach((mode, k) => {
      const turns = TWO_PI * mode.freqHz * (1 + (pitch - 0.5) * (rolls ? 0.14 : 0.05)) / sampleRateHz, fade = Math.max(mode.decayPerS, LEAST_DECAY) / sampleRateHz;
      const from = Math.max(0, startsAt), to = Math.min(m.out.length, startsAt + Number(rings));
      for (let i = from; i < to; i++) m.out[i]! += knock * ringsPa[k]! * Math.exp(-fade * (i - startsAt)) * Math.sin(turns * (i - startsAt));
    });
  }
}
