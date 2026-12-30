import type { SoundEventKind } from '../events';
import { highestHz, type Making } from '../making';
import { samePower, type SoundMedium } from '../wave/medium';
import { joulesPerPa2S, soundPerEventJ, STANDARD_GRAVITY_MS2 } from '../wave/power';
import { comesAndGoes, heardEvents } from '../schedule';
import { drawFour, TWO_PI } from '../time';

export interface Liquid { readonly densityKgM3: number; readonly soundMps: number; readonly viscosityPaS: number }
// source: Kinsler and others, Fundamentals of Acoustics, fresh water at 20 C.
const FRESH_WATER: Liquid = { densityKgM3: 998.2, soundMps: 1482, viscosityPaS: 1.002e-3 };
const AIR_HEAT_RATIO = 1.4;

// source: Minnaert 1933, Phil. Mag. 16, 235.
export const bubbleHz = (radiusM: number, pressurePa: number, liquidKgM3: number, heatRatio: number): number => Math.sqrt(3 * heatRatio * pressurePa / liquidKgM3) / (TWO_PI * radiusM);

export interface Gas { readonly heatRatio: number; readonly densityKgM3: number; readonly viscosityPaS: number }
// source: Devin 1959, JASA 31, 1654: loss by sound sent, by the liquid's friction and by heat; heat's way in the gas by Eucken's ratio 4 g / (9 g - 5).
export function bubbleDecay(radiusM: number, freqHz: number, liquid: Liquid, gas: Gas): number {
  const w = TWO_PI * freqHz, g = gas.heatRatio, heatM2S = gas.viscosityPaS / gas.densityKgM3 * (9 * g - 5) / (4 * g);
  const sent = w * radiusM / liquid.soundMps, friction = 4 * liquid.viscosityPaS / (liquid.densityKgM3 * w * radiusM ** 2), heat = 3 * (g - 1) / radiusM * Math.sqrt(heatM2S / (2 * w));
  return 0.5 * w * (sent + friction + heat);
}
const gasInside = (m: SoundMedium): Gas => m.kind === 'gas' ? m : { heatRatio: AIR_HEAT_RATIO, densityKgM3: 1.204 * m.pressurePa / 101325, viscosityPaS: 1.81e-5 };

const QUIET = 7.2, LONGEST_RING_S = 0.45;
export function renderBubbles(m: Making, kind: SoundEventKind): void {
  const { radiusOctaves = 0.5, depthM = 0, gravityMs2 = STANDARD_GRAVITY_MS2, rising = 0.1, loudPa = 0 } = m.numbers;
  const liquid = m.medium.kind === 'liquid' ? m.medium : FRESH_WATER, gas = gasInside(m.medium), pressurePa = m.medium.pressurePa + liquid.densityKgM3 * gravityMs2 * depthM;
  // source: Minnaert 1933, frequency times radius is constant for a given liquid and pressure.
  const radiusM = m.numbers.bubbleHz === undefined ? m.numbers.radiusM ?? 0.0018
    : bubbleHz(1, pressurePa, liquid.densityKgM3, gas.heatRatio) / m.numbers.bubbleHz;
  const couples = m.medium.kind === 'liquid' ? 1 : samePower(m.medium), top = highestHz(m.sampleRateHz);
  const energyJ = soundPerEventJ(m.numbers);
  const gate = comesAndGoes(m, kind, LONGEST_RING_S);
  for (const { event, startsAt } of heardEvents(m, kind, LONGEST_RING_S)) {
    const [size, start] = drawFour(event.seed, 'sound.bubble', 0n), radius = radiusM * 2 ** ((2 * size - 1) * radiusOctaves), pitch = bubbleHz(radius, pressurePa, liquid.densityKgM3, gas.heatRatio);
    if (pitch >= top) continue;
    const decay = bubbleDecay(radius, pitch, liquid, gas), swellS = 0.5 / pitch, rings = Math.min(LONGEST_RING_S, QUIET / decay);
    // source: van den Doel 2005, Physically based models for liquid sounds: a bubble near the surface rises in pitch at 0.1 of its decay, and is louder about as its size.
    // source: the cycle-averaged integral of a damped sinusoid of unit peak is 1 / (4 decay).
    const peak = energyJ === undefined ? loudPa * couples * radius / radiusM : Math.sqrt(4 * decay * energyJ / joulesPerPa2S(m.medium));
    const loud = (gate?.(m.startSample + BigInt(startsAt)) ?? 1) * peak * Math.sqrt(event.energyOverMean), climbs = 0.5 * rising * decay;
    const from = Math.max(0, startsAt), to = Math.min(m.out.length, startsAt + Math.floor(rings * m.sampleRateHz));
    for (let i = from; i < to; i++) {
      const t = (i - startsAt) / m.sampleRateHz;
      m.out[i]! += loud * Math.min(1, t / swellS) * Math.exp(-decay * t) * Math.sin(TWO_PI * (pitch * (t + climbs * t * t) + start));
    }
  }
}
