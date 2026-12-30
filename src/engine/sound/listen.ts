import { failed, succeeded, type Result } from '../../core/result';
import { moment, SECOND, steps, type Moment } from '../../universe/time/clock';
import { stripAt, stripOf, stripsFor, type Emit } from './emit';
import type { Decibels, Hertz, OutputMode, Seconds, SoundScene } from './room/faces';
import type { SoundFault } from './hear';
import { applyPackedScene, makeMixer, mixBlock, resetMixer, setMixerClock, setMixerExposure } from './mix/mixer.hot';
import { packSoundScene, Rows, splitMoment, type MixControls } from './mix/protocol';
import { hasStrip, layStrip } from './mix/strips/cache.hot';

export interface Listening {
  readonly start: Moment;
  readonly lengthS: Seconds;
  readonly emit: Emit;
  readonly rateHz?: Hertz;
  readonly output?: OutputMode;
  readonly fullScaleDb: Decibels;
  readonly held?: boolean;
  readonly controls?: MixControls;
  readonly sceneHz?: Hertz;
  readonly pace?: number;
  readonly leap?: { readonly atS: Seconds; readonly byS: Seconds };
}
export interface Listened { readonly left: Float32Array; readonly right: Float32Array; readonly leftPa: Float32Array; readonly rightPa: Float32Array; readonly rateHz: Hertz; readonly voices: number; readonly opsPerBlock: number }

const BLOCK = 128, AHEAD_S = 0.2;
export function listen(sceneAt: (t: Moment) => SoundScene, { start, lengthS, emit, rateHz = 48000, output = 'headphones', fullScaleDb, held = true, controls, sceneHz = 60, pace = 1, leap }: Listening): Result<Listened, SoundFault> {
  const mixer = makeMixer(rateHz, output), rows = new Rows(), count = Math.round(lengthS * rateHz), every = Math.max(BLOCK, Math.round(rateHz / sceneHz));
  const left = new Float32Array(count), right = new Float32Array(count), leftPa = new Float32Array(count), rightPa = new Float32Array(count), blockLeft = new Float32Array(BLOCK), blockRight = new Float32Array(BLOCK);
  setMixerExposure(mixer, fullScaleDb, Number(held));
  resetMixer(mixer);
  const show = (t: Moment, sudden: number): Result<undefined, SoundFault> => {
    const scene = sceneAt(t), { scene: packed, paths } = packSoundScene(scene, rows, controls), { secLo, secMid, secHi, fracS } = splitMoment(t);
    if (scene.medium) for (const want of stripsFor(scene.sources, paths, rows.settle(scene.sources.map(s => s.address)), t, AHEAD_S * Math.max(1, pace), scene.medium)) {
      const pos = stripAt(want.nth);
      if (hasStrip(mixer.strips, want.row, want.owner, pos.secLo, pos.secMid, pos.secHi, pos.part)) continue;
      const strip = stripOf(emit, want, scene.medium);
      if (!strip.ok) return failed(strip.error);
      const { row, owner, part, samples } = strip.value;
      layStrip(mixer.strips, row, owner, strip.value.secLo, strip.value.secMid, strip.value.secHi, part, samples);
    }
    setMixerClock(mixer, secLo, secMid, secHi, fracS, pace, 1 - sudden);
    applyPackedScene(mixer, packed, sudden);
    return succeeded(undefined);
  };
  const leapAt = leap ? Math.round(leap.atS * rateHz) : Infinity;
  let ops = 0, blocks = 0;
  for (let at = 0, nextScene = 0; at < count;) {
    const leapt = at >= leapAt;
    if (at >= nextScene || at === leapAt) {
      const shown = show(moment(start + BigInt(Math.floor(at * pace / rateHz * Number(SECOND))) + (leap && leapt ? steps(leap.byS) : 0n)), Number(at === 0));
      if (!shown.ok) return shown;
      nextScene = at + every;
    }
    const many = Math.min(BLOCK, count - at, leapt ? BLOCK : leapAt - at);
    mixBlock(mixer, blockLeft, blockRight, many);
    for (let i = 0; i < many; i++) {
      left[at + i] = blockLeft[i]!;
      right[at + i] = blockRight[i]!;
      leftPa[at + i] = mixer.paLeft[i]!;
      rightPa[at + i] = mixer.paRight[i]!;
    }
    at += many;
    ops += mixer.opsLastBlock;
    blocks++;
  }
  return succeeded({ left, right, leftPa, rightPa, rateHz, voices: mixer.activeVoiceCount, opsPerBlock: ops / blocks });
}
