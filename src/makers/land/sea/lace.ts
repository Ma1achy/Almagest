import { answer, type Core } from './core';

// source: sea/rust foam.rs Lace, 27 footprints by 33 cover fractions and three moments per texel.
export function lacePyramid(core: Core) {
  core.lace();
  const raw = answer(core);
  const thresholds = 27 * 33;
  const data = new Float32Array(thresholds + 1 + 4 * (1024 ** 2 - 2 ** 2));
  data.set(raw.subarray(0, thresholds));
  data.set(raw.subarray(thresholds), thresholds + 1);
  const maps = [data.subarray(thresholds + 1, thresholds + 1 + 3 * 1024 ** 2)];
  for (let n = 1024; n > 4; n /= 2) {
    const map = maps[maps.length - 1]!;
    const start = map.byteOffset / Float32Array.BYTES_PER_ELEMENT + map.length;
    const half = n / 2;
    const next = data.subarray(start, start + 3 * half ** 2);
    for (let y = 0; y < half; y++) for (let x = 0; x < half; x++) for (let channel = 0; channel < 3; channel++) {
      const i = 6 * (y * n + x) + channel;
      next[3 * (y * half + x) + channel] = 0.25 * (map[i]! + map[i + 3]! + map[i + 3 * n]! + map[i + 3 * n + 3]!);
    }
    maps.push(next);
  }
  return { level: data.subarray(0, thresholds), maps, data };
}
