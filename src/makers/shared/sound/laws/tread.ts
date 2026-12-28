import type { Bed } from '../../../../core/physics/matter/types';
import type { SoundEventKind } from '../events';
import { highestHz, type Making, type SoundSolid } from '../making';
import { joulesPerPa2S, loadInN } from '../wave/power';
import { heardEvents } from '../schedule';
import { drawFour, TWO_PI } from '../time';

// source: ground reaction of a walking foot, two humps of about 1.2 and 1.1 of the weight, heel then toe (Winter, The Biomechanics and Motor Control of Human Gait, from memory).
const HUMPS = [{ starts: 0, peak: 1.2 }, { starts: 0.5, peak: 1.1 }] as const;
const RISE_SHARE = 0.25, MOST_BREAKS = 200, QUIET = 6.9, LONGEST_RING_S = 0.2;
// source: PRIOR: snow grows stiffer and stronger as it cools, about twice at 20 K under its melting (Mellor 1975, A review of basic snow mechanics, from memory); no law of the squeak of cold snow is taken, for none is settled.
const DOUBLES_K = 20, MOST_COLD = 2, LEAST_COLD = 0.5;

export interface Sunk { readonly bed: Bed; readonly sinkM: number; readonly pieces: number; readonly cold: number; readonly pressurePa: number }
// source: a bed gives way under a load as a hyperbola (Kondner 1963, J. Soil Mech. 89): sink = R p / (p + bearing), no deeper than it lies. The grains in the pressed volume are that volume over one grain's cube.
export function sunkIn({ bed }: SoundSolid, loadN: number, footM: number, depthM: number, warmthK: number): Sunk | undefined {
  if (!bed) return undefined;
  const { bearingPa, pieceM, softensAtK } = bed, cold = softensAtK === undefined ? 1 : Math.min(MOST_COLD, Math.max(LEAST_COLD, 1 + (softensAtK - warmthK) / DOUBLES_K));
  const areaM2 = Math.PI * footM * footM, pressurePa = loadN / areaM2, sinkM = Math.min(depthM, footM * pressurePa / (pressurePa + bearingPa * cold));
  return { bed, sinkM, pieces: areaM2 * sinkM / pieceM ** 3, cold, pressurePa };
}

export interface Rattle { readonly freqHz: number; readonly decayPerS: number; readonly sentShare: number }
// source: a grain on its contacts under the force p d^2, Hertz: stiffness (6 E*^2 R F)^(1/3) with R a quarter of the grain (two like balls). Of its swing's energy a small ball swinging to and fro sends rho c pi a^2 (4 / 3) (k a)^4 / (4 + (k a)^4) per unit speed squared (Morse and Ingard, Theoretical Acoustics, chapter 7); the rest is lost in the stuff, 2 pi f eta.
export function rattleOf(struck: SoundSolid, grainM: number, pressurePa: number, cold: number, airKgM3: number, soundMps: number): Rattle {
  const soft = cold * struck.youngPa / (1 - struck.poisson ** 2), stiffness = Math.cbrt(6 * soft ** 2 * (grainM / 4) * pressurePa * grainM ** 2);
  const grainKg = struck.densityKgM3 * Math.PI / 6 * grainM ** 3, freqHz = Math.sqrt(stiffness / grainKg) / TWO_PI;
  const around = TWO_PI * freqHz * grainM / 2 / soundMps, sent = airKgM3 * soundMps * Math.PI * (grainM / 2) ** 2 * 4 / 3 * around ** 4 / (4 + around ** 4) / grainKg, lost = TWO_PI * freqHz * struck.lossFactor;
  return { freqHz, decayPerS: 0.5 * (lost + sent), sentShare: sent / (lost + sent) };
}

export function renderTread(m: Making, kind: SoundEventKind): void {
  const { struck, numbers, sampleRateHz, medium } = m, { footM = 0.07, depthM = 0.3, stanceS = 0.6, bodyK } = numbers;
  if (!struck) return;
  const sunk = sunkIn(struck, loadInN(numbers, 735), footM, depthM, bodyK ?? medium.temperatureK);
  if (!sunk || sunk.sinkM <= 0) return;
  const { bed: { pieceM, rattleShare }, pieces, cold } = sunk;
  // source: powers of swings that keep no step add, so each break drawn stands for as many as the bed has over the breaks drawn.
  const breaks = Math.max(1, Math.min(MOST_BREAKS, Math.round(pieces))), each = pieces / breaks, top = highestHz(sampleRateHz);
  for (const { event, startsAt } of heardEvents(m, kind, stanceS + LONGEST_RING_S)) {
    HUMPS.forEach((hump, h) => {
      for (let k = 0; k < breaks; k++) {
        const [when, share, size, turn] = drawFour(event.seed, 'sound.tread', BigInt(k), h);
        // source: PRIOR: the load rises as sin^2 and what yields is what it first reaches, so the load at a break is even between none and the peak.
        const pressurePa = hump.peak * sunk.pressurePa * when * event.energyOverMean, atS = stanceS * (hump.starts + RISE_SHARE * 2 / Math.PI * Math.asin(Math.sqrt(when)));
        const grainM = pieceM * (0.5 + size), rattle = rattleOf(struck, grainM, pressurePa, cold, medium.densityKgM3, medium.soundMps);
        if (rattle.freqHz >= top || rattle.freqHz <= 0) continue;
        // source: PRIOR: the works freed spread as an exponential draw of mean 1; the bed says what share of one sets its grain swinging.
        const workJ = rattleShare * pressurePa * pieceM ** 3 * -Math.log(1 - share * (1 - 1e-6)), peak = Math.sqrt(each * workJ * rattle.sentShare * 4 * rattle.decayPerS / joulesPerPa2S(medium));
        const at = startsAt + Math.round(atS * sampleRateHz), from = Math.max(0, at), to = Math.min(m.out.length, at + Math.floor(Math.min(LONGEST_RING_S, QUIET / rattle.decayPerS) * sampleRateHz));
        const turns = TWO_PI * rattle.freqHz / sampleRateHz, fade = rattle.decayPerS / sampleRateHz, sign = turn < 0.5 ? -1 : 1;
        for (let i = from; i < to; i++) m.out[i]! += sign * peak * Math.exp(-fade * (i - at)) * Math.sin(turns * (i - at));
      }
    });
  }
}
