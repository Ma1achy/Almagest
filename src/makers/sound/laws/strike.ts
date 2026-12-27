import { addJolt, contactS, joltPa, pushAt } from '../contact';
import { highestHz, type Making, type SoundSolid } from '../making';
import type { SoundEventKind } from '../events';
import { heardEvents } from '../schedule';
import { drawFour, TWO_PI } from '../time';
import { modesOf, shearPa, tunedTo, type Body, type Mode } from './modes';

const LONGEST_RING_S = 4, QUIET = 6.9, LOWEST_HEARD_HZ = 18;
// source: ratios of a just chord, 1, 3/2, 2, 5/2, for plates that hang together.
const CHORD = [1, 1.5, 2, 2.5];
const ringOf = (mode: Mode) => Math.min(LONGEST_RING_S, QUIET / mode.decayPerS);

function strikeModes(m: Making, body: Body): Mode[] {
  const { modeCount = 6, chordCount = 1 } = m.numbers, plates = CHORD.slice(0, chordCount);
  return plates.flatMap(ratio => modesOf({ ...body, sizeM: body.sizeM / Math.sqrt(ratio) }, m.medium, modeCount)).filter(x => x.freqHz > LOWEST_HEARD_HZ && x.freqHz < highestHz(m.sampleRateHz));
}

// source: Lysmer 1965: ground under a round foot gives as a spring of 4 G R / (1 - nu) and swallows its own swings; the face that moves sends p = rho A (dv/dt) / (2 pi r) over a floor (Kinsler and others, chapter 7). The push rises and falls as sin^4.
function addGive(m: Making, struck: SoundSolid, startsAt: number, contact: number, radiusM: number, push: number): void {
  const springNM = 4 * shearPa(struck) * radiusM / (1 - struck.poisson), size = m.medium.densityKgM3 * radiusM ** 2 / (2 * springNM) * 8 * push / (3 * contact) * (Math.PI / contact) ** 2;
  const from = Math.max(0, startsAt), to = Math.min(m.out.length, startsAt + Math.ceil(contact * m.sampleRateHz));
  for (let i = from; i < to; i++) {
    const s2 = Math.sin(Math.PI * (i - startsAt) / (m.sampleRateHz * contact)) ** 2;
    m.out[i]! += size * s2 * (12 - 16 * s2);
  }
}

export function renderStrike(m: Making, kind: SoundEventKind): void {
  const { struck, striker, numbers } = m;
  if (!struck) return;
  const { sizeM = 0.3, thicknessM = 0.03, tensionNm = 0, beddingLoss = 0, strikerKg = 0.1, strikerRadiusM = 0.02, speedMs = 1, pitchSpread = 0, pitchHz, bodyK, heldNsM } = numbers;
  const body = m.shape === 'ground' ? undefined : { solid: struck, shape: m.shape, sizeM, thicknessM, tensionNm, beddingLoss, warmthK: bodyK, heldNsM }, modes = body ? strikeModes(m, pitchHz ? tunedTo(pitchHz, body) : body) : [];
  const longest = modes.reduce((most, x) => Math.max(most, ringOf(x)), 0.1);
  for (const { event, startsAt } of heardEvents(m, kind, longest)) {
    const speed = speedMs * Math.sqrt(event.energyOverMean), contact = contactS({ struck, striker, strikerKg, radiusM: strikerRadiusM, speedMs: speed });
    const pitch = 1 + (drawFour(event.seed, 'sound.strike', 0n)[0] - 0.5) * pitchSpread;
    addJolt(m.out, startsAt, contact * m.sampleRateHz, joltPa(m.medium, strikerRadiusM, speed, contact));
    if (!body) addGive(m, struck, startsAt, contact, strikerRadiusM, strikerKg * speed);
    // source: two bodies that meet share the push by both masses (Goldsmith, Impact, chapter 2): J = v / (1 / m + sum of c^2 / M over the swings), c the swing's shape at the place struck.
    const places = modes.map((_, k) => Math.cos(Math.PI * drawFour(event.seed, 'sound.strike-place', BigInt(k))[0])), gives = modes.reduce((sum, x, k) => sum + places[k]! ** 2 / x.movingKg, 0), impulse = strikerKg * speed / (1 + strikerKg * gives);
    modes.forEach((mode, k) => {
      const turns = TWO_PI * mode.freqHz * pitch / m.sampleRateHz, fade = mode.decayPerS / m.sampleRateHz;
      const loud = impulse * places[k]! * mode.pressurePerPush * pushAt(mode.freqHz * pitch, contact), rises = contact * m.sampleRateHz;
      const from = Math.max(0, startsAt), to = Math.min(m.out.length, startsAt + Math.floor(ringOf(mode) * m.sampleRateHz));
      for (let i = from; i < to; i++) {
        const since = i - startsAt, rise = since < rises ? 0.5 - 0.5 * Math.cos(Math.PI * since / rises) : 1;
        m.out[i]! += loud * rise * Math.exp(-fade * since) * Math.sin(turns * since);
      }
    });
  }
}
