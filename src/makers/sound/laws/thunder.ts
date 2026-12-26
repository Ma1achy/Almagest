import type { SoundEventKind } from '../events';
import type { Making } from '../making';
import { amplitudeLossAt, impedance, type SoundMedium } from '../medium';
import { heardEvents } from '../schedule';
import { drawFour, TWO_PI } from '../time';
import { blast, PULSE_LENGTHS } from './crackle';

export interface Bolt { readonly channelM: number; readonly distanceM: number; readonly energyJPerM: number }
export interface Clap { readonly delayS: number; readonly pushS: number; readonly riseS: number; readonly loudPa: number }

const PIECES = 48;
// source: Holmes, Brook, Krehbiel and McCrory 1971, JGR 76, 2106: 0.18 % of a flash goes into thunder.
const HEARD_SHARE = 0.0018;
// source: mean over time of the square of a Friedlander push of length T, for a peak of 1: T / 4.
const PUSH_SQUARE = 0.25;

// source: Few 1969, JGR 74, 6926: a crooked channel as a string of shocks whose sound is loudest at 0.63 c sqrt(P / E) near by. That the push grows with the way as below is PRIOR, set so that thunder a kilometre off is loudest at 50 to 200 Hz.
const nearPushS = (bolt: Bolt, medium: SoundMedium) => Math.sqrt(bolt.energyJPerM / medium.pressurePa) / (TWO_PI * 0.63 * medium.soundMps);
export function clapsOf(bolt: Bolt, medium: SoundMedium, seed: number): Clap[] {
  const spentM = Math.sqrt(bolt.energyJPerM / (Math.PI * medium.pressurePa)), step = bolt.channelM / PIECES, out: Clap[] = [];
  let x = bolt.distanceM, y = 0, z = 0;
  for (let i = 0; i < PIECES; i++) {
    const [u, v, w, length] = drawFour(seed, 'sound.thunder', BigInt(i)), dx = (u - 0.5) * step * 1.1, dy = (v - 0.5) * step * 1.1, dz = step * (0.7 + 0.6 * w);
    const way = Math.hypot(x + dx / 2, y + dy / 2, z + dz / 2), piece = Math.hypot(dx, dy, dz), along = ((x + dx / 2) * dx + (y + dy / 2) * dy + (z + dz / 2) * dz) / (way * piece);
    const pushS = nearPushS(bolt, medium) * (1 + 0.35 * Math.sqrt(way / (15 * spentM))) * (0.75 + 0.5 * length);
    const heardJ = HEARD_SHARE * bolt.energyJPerM * piece * (1 - 0.8 * along * along), peak = Math.sqrt(heardJ * impedance(medium) / (4 * Math.PI * way * way * PUSH_SQUARE * pushS));
    out.push({ delayS: way / medium.soundMps, pushS, riseS: Math.min(0.45, way / 12000) * pushS, loudPa: peak * Math.exp(-amplitudeLossAt(medium, 1 / (TWO_PI * pushS)) * way) });
    x += dx; y += dy; z += dz;
  }
  return out;
}

export function renderThunder(m: Making, kind: SoundEventKind): void {
  const { channelM = 3200, distanceM = 1200, energyJPerM = 4e4 } = m.numbers, farthestM = Math.hypot(distanceM + 0.55 * channelM, 0.55 * channelM, 1.3 * channelM);
  for (const { event, startsAt } of heardEvents(m, kind, farthestM / m.medium.soundMps + 2)) {
    for (const clap of clapsOf({ channelM, distanceM, energyJPerM: energyJPerM * event.energy }, m.medium, event.seed)) {
      const at = startsAt + Math.round(clap.delayS * m.sampleRateHz), from = Math.max(0, at), to = Math.min(m.out.length, at + Math.floor(PULSE_LENGTHS * clap.pushS * m.sampleRateHz));
      for (let i = from; i < to; i++) m.out[i]! += clap.loudPa * blast((i - at) / m.sampleRateHz, clap.pushS, clap.riseS);
    }
  }
}
