import type { SoundEventKind } from '../events';
import type { Making } from '../making';
import { amplitudeLossAt, impedance, type SoundMedium } from '../wave/medium';
import { heardEvents } from '../schedule';
import { drawFour, TWO_PI } from '../time';
import { blast, PULSE_LENGTHS, PUSH_SQUARE } from './crackle';

export interface Bolt { readonly channelM: number; readonly distanceM: number; readonly energyJPerM: number }
export interface Clap { readonly delayS: number; readonly pushS: number; readonly riseS: number; readonly loudPa: number }

// source: PRIOR: forty-eight bends, up to 128 stratified samples per bend to resolve the shock along the channel.
const PIECES = 48, MAX_SAMPLES = 128;
// source: Holmes, Brook, Krehbiel and McCrory 1971, JGR 76, 2106: 0.18 % of a flash goes into thunder.
const HEARD_SHARE = 0.0018;

// source: Few 1969, JGR 74, 6926: a crooked channel as a string of shocks whose sound is loudest at 0.63 c sqrt(P / E) near by.
const nearPushS = (bolt: Bolt, medium: SoundMedium) => Math.sqrt(bolt.energyJPerM / medium.pressurePa) / (TWO_PI * 0.63 * medium.soundMps);

// source: Pierce, Acoustics, nonlinear propagation. Cylindrical weak shock, p T sqrt(r) conserved, dT/dr = beta p / (2 rho c³). Match the cylindrical flux at the end of the blast.
function durationOf(bolt: Bolt, medium: SoundMedium) {
  const startM = Math.sqrt(bolt.energyJPerM / (Math.PI * medium.pressurePa));
  const durationS = nearPushS(bolt, medium), beta = (medium.heatRatio + 1) / 2;
  const pressurePa = Math.sqrt(HEARD_SHARE * bolt.energyJPerM * impedance(medium) / (TWO_PI * startM * PUSH_SQUARE * durationS));
  const growth = 2 * beta * pressurePa * durationS * Math.sqrt(startM) / (medium.densityKgM3 * medium.soundMps ** 3);
  return (distanceM: number) => Math.sqrt(durationS ** 2 + growth * Math.max(0, Math.sqrt(distanceM) - Math.sqrt(startM)));
}

export function clapsOf(bolt: Bolt, medium: SoundMedium, seed: number): Clap[] {
  const durationS = durationOf(bolt, medium), step = bolt.channelM / PIECES, out: Clap[] = [];
  let x = bolt.distanceM, y = 0, z = 0;
  for (let i = 0; i < PIECES; i++) {
    const [u, v, w] = drawFour(seed, 'sound.thunder', BigInt(i)), dx = (u - 0.5) * step * 1.1, dy = (v - 0.5) * step * 1.1, dz = step * (0.7 + 0.6 * w);
    const pieceM = Math.hypot(dx, dy, dz);
    const centreM = Math.hypot(x + dx / 2, y + dy / 2, z + dz / 2);
    const samples = Math.min(MAX_SAMPLES, Math.ceil(pieceM / (medium.soundMps * durationS(centreM))));
    const joules = HEARD_SHARE * bolt.energyJPerM * pieceM / samples;
    for (let j = 0; j < samples; j++) {
      const fraction = (j + drawFour(seed, 'sound.thunder', BigInt(i), j + 1)[0]) / samples;
      const px = x + fraction * dx, py = y + fraction * dy, pz = z + fraction * dz;
      const way = Math.hypot(px, py, pz), pushS = durationS(way);
      const peak = Math.sqrt(joules * impedance(medium) / (4 * Math.PI * way * way * PUSH_SQUARE * pushS));
      // source: Stokes absorption exp(-a omega² r) gives a Gaussian impulse with variance 2ar, using local attenuation at the pulse frequency.
      const loss = amplitudeLossAt(medium, 1 / (TWO_PI * pushS));
      const riseS = Math.sqrt(2 * way * loss) * pushS;
      out.push({ delayS: way / medium.soundMps, pushS, riseS, loudPa: peak * Math.exp(-loss * way) });
    }
    x += dx; y += dy; z += dz;
  }
  return out;
}

export function renderThunder(m: Making, kind: SoundEventKind): void {
  const { channelM = 3200, distanceM = 1200, energyJPerM = 4e4 } = m.numbers, farthestM = Math.hypot(distanceM + 0.55 * channelM, 0.55 * channelM, 1.3 * channelM);
  for (const { event, startsAt } of heardEvents(m, kind, farthestM / m.medium.soundMps + 2)) {
    for (const clap of clapsOf({ channelM, distanceM, energyJPerM: energyJPerM * event.energyOverMean }, m.medium, event.seed)) {
      const at = startsAt + Math.round(clap.delayS * m.sampleRateHz), from = Math.max(0, at), to = Math.min(m.out.length, at + Math.floor(PULSE_LENGTHS * clap.pushS * m.sampleRateHz));
      for (let i = from; i < to; i++) m.out[i]! += clap.loudPa * blast((i - at) / m.sampleRateHz, clap.pushS, clap.riseS);
    }
  }
}
