import { blueNoiseRanks } from '../../../../generated/blue-noise.gen';

export { default as rayStartCode } from './ray-start.wgsl?raw';

export function rayStartWords(): Uint32Array<ArrayBuffer> {
  const ranks = blueNoiseRanks();
  return Uint32Array.from({ length: ranks.length / 2 }, (_, i) => ranks[2 * i]! | ranks[2 * i + 1]! << 16);
}
