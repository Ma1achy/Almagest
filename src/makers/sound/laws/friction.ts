import type { SoundEventKind } from '../events';
import { addJolt, contactS, joltPa, pushAt } from '../contact';
import { highestHz, type Making } from '../making';
import { addNoise, shareOfPower } from '../noise';
import { comesAndGoes } from '../schedule';
import { drawFour, floorDiv, samplesIn, TWO_PI, wandering } from '../time';
import { modesOf, tunedTo } from './modes';

const MOST_SLIPS_HZ = 450, LEAST_DECAY = 20, RING_S = 0.35;
// source: OURS, set by nobody's measurement: how the loudness of rubbing and rolling is shared between the ringing body and the hiss of its grain.
const HISS_SHARE = 0.3;

// source: Akay 2002, Acoustics of friction, JASA 111, 1525; van den Doel, Kry and Pai 2001, FoleyAutomatic: small knocks at the rate the bumps go by.
export function renderFriction(m: Making, rolls: boolean, kind: SoundEventKind): void {
  const { struck, striker, numbers, sampleRateHz, seed, startSample } = m;
  if (!struck) return;
  const { sizeM = 0.2, thicknessM = 0.03, beddingLoss = 0, speedMs = 0.3, loadN = 10, loudPa = 0, touchM2 = 0.01, pitchHz } = numbers;
  const bumpM = Math.hypot(struck.asperityM, striker?.asperityM ?? 0), passesHz = speedMs / bumpM, slipsHz = Math.min(MOST_SLIPS_HZ, passesHz);
  const loudness = comesAndGoes(m, kind), loud = loudPa * Math.sqrt(loadN / 10 * speedMs / 0.3);
  const body = { solid: struck, shape: m.shape === 'ground' ? 'sphere' as const : m.shape, sizeM, thicknessM, tensionNm: 0, beddingLoss }, modes = modesOf(pitchHz ? tunedTo(pitchHz, body) : body, m.medium, 4).filter(x => x.freqHz < highestHz(sampleRateHz));
  const parts = modes.map(x => x.pressurePerPush * pushAt(x.freqHz, 1 / passesHz)), all = Math.hypot(...parts) || 1;
  // source: the loose grains under the touching face knock on each other at the speed of the slide, as many as it covers, and keep no step: their powers add.
  const grainKg = struck.densityKgM3 * Math.PI / 6 * bumpM ** 3, knockS = contactS({ struck, striker: struck, strikerKg: grainKg, radiusM: bumpM / 2, speedMs }), grains = Math.max(1, touchM2 / bumpM ** 2) * passesHz / slipsHz;
  const grainPa = joltPa(m.medium, bumpM / 2, speedMs, knockS) * Math.sqrt(struck.looseShare * grains);
  const cell = samplesIn(1 / slipsHz, sampleRateHz), rings = samplesIn(RING_S, sampleRateHz), tension = wandering(seed, 'sound.friction-tension', 0.35, sampleRateHz);
  const last = floorDiv(startSample + BigInt(m.out.length), cell);
  for (let c = floorDiv(startSample - rings, cell) - 1n; c <= last; c++) {
    const [when, size, pitch] = drawFour(seed, 'sound.friction', c), uneven = rolls ? 0.85 : 0.35;
    const at = c * cell + BigInt(Math.floor((0.5 + (when - 0.5) * uneven) * Number(cell))), startsAt = Number(at - startSample);
    const strength = (loudness?.(at) ?? 1) * (0.65 + 0.35 * tension(at)) * (0.35 + 1.3 * size), knock = loud * strength / Math.sqrt(1 + slipsHz / LEAST_DECAY);
    if (strength === 0) continue;
    addJolt(m.out, startsAt, knockS * sampleRateHz, grainPa * strength);
    if (loud === 0) continue;
    modes.forEach((mode, k) => {
      const turns = TWO_PI * mode.freqHz * (1 + (pitch - 0.5) * (rolls ? 0.14 : 0.05)) / sampleRateHz, fade = Math.max(mode.decayPerS, LEAST_DECAY) / sampleRateHz;
      const from = Math.max(0, startsAt), to = Math.min(m.out.length, startsAt + Number(rings));
      for (let i = from; i < to; i++) m.out[i]! += knock * parts[k]! / all * Math.exp(-fade * (i - startsAt)) * Math.sin(turns * (i - startsAt));
    });
  }
  if (loud === 0) return;
  const middle = Math.min(0.6 * highestHz(sampleRateHz), passesHz), share = shareOfPower(f => 1 / (1 + ((f - middle) / (0.9 * middle)) ** 2), sampleRateHz);
  const power = (f: number) => (HISS_SHARE * loud) ** 2 * share(f);
  addNoise(m, 'sound.friction-hiss', () => power, loudness);
}
