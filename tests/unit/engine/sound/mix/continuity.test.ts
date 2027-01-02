import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import type { Emit } from '../../../../../src/engine/sound/emit';
import { applyPackedScene, makeMixer, MAX_SOURCES, mixBlock, setMixerClock } from '../../../../../src/engine/sound/mix/mixer.hot';
import { packSoundScene, Rows, splitMoment, type WorkletCommand } from '../../../../../src/engine/sound/mix/protocol';
import { steps } from '../../../../../src/universe/time/clock';
import { heard, RATE, scene, source, towards, way } from './ears-kit';

it('renders a strip again after its row was lent to another source', () => {
  const kept = Array.from({ length: MAX_SOURCES - 1 }, (_, i) => source(`kept ${i}`));
  const a = scene([way('a', towards(0), 1)], { sources: [...kept, source('a')] });
  const b = scene([way('b', towards(0), 1)], { sources: [...kept, source('b'), source('overflow')] });
  const made: string[] = [];
  const strip: Emit = ({ address }, at, count) => {
    made.push(`${address} ${at}`);
    return succeeded(new Float32Array(count).fill(1));
  };
  heard(t => t < steps(10.016) || t >= steps(10.033) ? a : b, strip, { start: steps(10), lengthS: 0.06 });
  expect(made.filter(key => key === `a ${steps(10)}`)).toHaveLength(2);
});

it('renders the new law when the source and strip time stay the same', () => {
  const paths = [way('a', towards(0), 1)];
  const a = scene(paths, { sources: [source('a', 'tone')] });
  const b = scene(paths, { sources: [source('a', 'wind-leaves')] });
  const made: string[] = [];
  const strip: Emit = ({ make }, at, count) => {
    if (at === steps(10)) made.push(make.law);
    return succeeded(new Float32Array(count).fill(1));
  };
  heard(t => t < steps(10.016) ? a : b, strip, { start: steps(10), lengthS: 0.06 });
  expect(made).toEqual(['tone', 'wind-leaves']);
});

it('advances and trims through the epoch without discarding the tail', () => {
  const mixer = makeMixer();
  const start = splitMoment(steps(-0.5 / RATE));
  const packed = packSoundScene(scene([way('a', towards(40), 1)]), new Rows());
  setMixerClock(mixer, start.secLo, start.secMid, start.secHi, start.fracS, 1, 0);
  applyPackedScene(mixer, packed.scene, 1);
  mixBlock(mixer, new Float32Array(1), new Float32Array(1), 1);
  expect(mixer.secMid).toBe(0);
  expect(mixer.secHi).toBe(0);

  setMixerClock(mixer, start.secLo, start.secMid, start.secHi, start.fracS, 1, 0);
  const ending = splitMoment(steps(0.01));
  setMixerClock(mixer, ending.secLo, ending.secMid, ending.secHi, ending.fracS, 1, 1);
  expect(mixer.rateTrim).toBeCloseTo(1 + 0.25 * (0.01 + 0.5 / RATE), 8);
  expect(mixer.jumpRemaining).toBe(0);
});

it('reads the same pressure through the epoch as through an ordinary second', () => {
  const shore = scene([way('a', towards(0), 10)]);
  const strip: Emit = (_, __, count) => succeeded(new Float32Array(count).fill(1));
  const nearZero = heard(shore, strip, { start: steps(-0.05), lengthS: 0.1 });
  const later = heard(shore, strip, { start: steps(9.95), lengthS: 0.1 });
  expect(nearZero.leftPa.reduce((max, sample, i) => Math.max(max, Math.abs(sample - later.leftPa[i]!)), 0)).toBe(0);
});

it('updates the worklet output without using an iterator on the audio block', async () => {
  const port = { onmessage: (_: { data: WorkletCommand }) => {} };
  type Registered = new () => { mixer: ReturnType<typeof makeMixer>; process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean };
  let Ears: Registered | undefined;
  vi.stubGlobal('registerProcessor', (_: string, processor: Registered) => { Ears = processor; });
  vi.stubGlobal('AudioWorkletProcessor', class { port = port; });
  vi.stubGlobal('sampleRate', RATE);
  try {
    await import('../../../../../src/engine/sound/mix/worklet.worker');
    const ears = new Ears!(), mixer = ears.mixer;
    const packed = packSoundScene(scene([way('a', towards(70), 2)]), new Rows());
    port.onmessage({ data: { type: 'scene', scene: packed.scene, clock: splitMoment(0n), pace: 1 } });
    const slot = mixer.slotActive.findIndex(Boolean);
    expect(slot).toBeGreaterThanOrEqual(0);
    expect(mixer.slotTargetDelayL[slot]).not.toBe(mixer.slotTargetDelayR[slot]);
    port.onmessage({ data: { type: 'output', output: 'mono' } });
    expect(mixer.slotTargetDelayL[slot]).toBe(mixer.slotTargetDelayR[slot]);
    const outputs = [[new Float32Array(128), new Float32Array(128)]];
    const iterator = vi.spyOn(outputs, Symbol.iterator);
    expect(ears.process([], outputs)).toBe(true);
    expect(iterator).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('copies complete and partial listening blocks without allocating array views', () => {
  const strip: Emit = (_, __, count) => succeeded(new Float32Array(count).fill(1));
  const shore = scene([way('a', towards(0), 10)]);
  const views = vi.spyOn(Float32Array.prototype, 'subarray');
  try {
    const sound = heard(shore, strip, { lengthS: 0.01 });
    expect(views).not.toHaveBeenCalled();
    expect(sound.leftPa).toHaveLength(480);
    expect(sound.leftPa.at(-1)).not.toBe(0);
  } finally {
    views.mockRestore();
  }
});
