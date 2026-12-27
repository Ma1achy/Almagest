import { BANDS, makeSplitter, weightsInto } from '../../../../../src/engine/sound/mix/bands.hot';
import { evaluateHeadDirection, HUMAN_BODY, makeHeadScratch, updateListenerAxes } from '../../../../../src/engine/sound/mix/head.hot';
import { makeEarLimiter, processEarAndLimitBlock } from '../../../../../src/engine/sound/mix/limiter.hot';
import { applyPackedScene, makeMixer, mixBlock, setMixerClock, turnMixerHead } from '../../../../../src/engine/sound/mix/mixer.hot';
import { hashString32, packSoundScene, Rows } from '../../../../../src/engine/sound/mix/protocol';
import { sphereEarDelaysInto, sphereMagnitudesInto } from '../../../../../src/engine/sound/mix/sphere.hot';
import { layStrip, makeStrips, readStrips, STRIP, STRIPS_HELD, STRIPS_PER_S } from '../../../../../src/engine/sound/mix/strips.hot';
import { addTail, configureTailFromFlat, makeTailFdn } from '../../../../../src/engine/sound/mix/tail.hot';
import { RATE, scene, towards, way } from '../../../engine/sound/mix/ears-kit';

const BLOCK = 128, HELD_S = STRIPS_HELD / STRIPS_PER_S;
const AHEAD = [0, 0, -1], UP = [0, 1, 0], AIR = { soundMps: 343.2 }, FAR = Float64Array.of(2);
const block = (high = 0) => new Float32Array(BLOCK).fill(high);
const strip = () => new Float32Array(STRIP).fill(0.1);

function mixer() {
  const mixed = makeMixer(RATE), rows = new Rows(), many = scene(Array.from({ length: 64 }, (_, i) => way(`s${i}`, towards(i * 5.6), 3 + i % 8)));
  const { scene: packed } = packSoundScene(many, rows), left = block(), right = block(), turns = Array.from({ length: 64 }, (_, i) => towards(i));
  for (const [address, row] of rows.settle(many.sources.map(s => s.address)))
    for (let k = 0; k < STRIPS_HELD; k++) layStrip(mixed.strips, row, hashString32(address), Math.floor(k / STRIPS_PER_S), 0, 0, k % STRIPS_PER_S, strip());
  setMixerClock(mixed, 1, 0, 0, 0, 1, 0);
  return (i: number) => {
    if (i % 8 === 0) applyPackedScene(mixed, packed, 0);
    const ahead = turns[i & 63]!;
    turnMixerHead(mixed, ahead, UP);
    mixBlock(mixed, left, right, BLOCK);
  };
}

/** One entry for every .hot file: what is made once, and then its frame. */
export const DRIVERS: Record<string, () => Promise<(i: number) => void> | ((i: number) => void)> = {
  'src/engine/sound/mix/bands.hot.ts': () => {
    const split = makeSplitter(RATE), target = new Float64Array(BANDS).fill(1), out = new Float64Array(BANDS);
    return i => { target[i % BANDS] = 0.5; weightsInto(split, target, out, 0); target[i % BANDS] = 1; };
  },
  'src/engine/sound/mix/head.hot.ts': () => {
    const head = makeHeadScratch(), ways = Array.from({ length: 64 }, (_, i) => towards(i * 5.6));
    return i => {
      updateListenerAxes(AHEAD, UP, 0, head.axes);
      evaluateHeadDirection(ways[i & 63]!, FAR, 0, HUMAN_BODY, AIR, RATE, 'headphones', head);
    };
  },
  'src/engine/sound/mix/limiter.hot.ts': () => {
    const limiter = makeEarLimiter(RATE), quiet = block(0.01), loud = block(20), left = block(), right = block();
    return i => { const heard = i & 64 ? loud : quiet; processEarAndLimitBlock(limiter, heard, heard, left, right, BLOCK); };
  },
  'src/engine/sound/mix/mixer.hot.ts': mixer,
  'src/engine/sound/mix/sphere.hot.ts': () => {
    const cosines = new Float64Array(2), delayS = new Float64Array(2), hz = Float64Array.of(500, 2000), left = new Float64Array(2), right = new Float64Array(2);
    return i => {
      const turn = (i & 63) / 64;
      cosines[0] = 2 * turn - 1;
      cosines[1] = 1 - 2 * turn;
      sphereEarDelaysInto(HUMAN_BODY, FAR, 0, cosines, AIR, delayS);
      sphereMagnitudesInto(HUMAN_BODY, FAR, 0, cosines, hz, AIR, left, right);
    };
  },
  'src/engine/sound/mix/strips.hot.ts': () => {
    const strips = makeStrips(1), kept = strip(), out = block();
    return i => {
      layStrip(strips, 0, 1, i % HELD_S, 0, 0, 0, kept);
      readStrips(strips, 0, i % HELD_S, 0, 0, 0, out, BLOCK);
    };
  },
  'src/engine/sound/mix/tail.hot.ts': () => {
    const tail = makeTailFdn(RATE), steps = 16, energy = new Float64Array(steps * BANDS).map((_, k) => 1e-3 * Math.exp(-Math.floor(k / BANDS) / 4));
    const axes = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, -1), feed = block(0.1), left = block(), right = block();
    return i => {
      if (i % 8 === 0) configureTailFromFlat(tail, steps, 0.05, 20, 0.5, 0, 0, -1, 1, energy, AIR.soundMps, axes);
      addTail(tail, feed, left, right, BLOCK, false);
    };
  },
};
