/** Kernels' rows as the lists that are inked: what the galaxy (cpu-stipple.ts) and its lens (cpu-lens.ts) both make. */
import type { Instance } from '../lines/galaxy/instance';
import type { InkLayer } from './layers';
import { INSTANCE_WORDS } from './marks/project-kernel';
import type { VectorOut } from './marks/vector-kernel';

/** Instances from a buffer of INSTANCE_WORDS words each. */
export function instanceList(fl: Float32Array, u: Uint32Array, count: number): Instance[] {
  const res = new Array<Instance>(count);
  for (let j = 0; j < count; j++) {
    const o = j * INSTANCE_WORDS;
    res[j] = {
      x: fl[o] ?? 0,
      y: fl[o + 1] ?? 0,
      layer: u[o + 2] ?? 0,
      alpha: fl[o + 3] ?? 0,
      m: [fl[o + 4] ?? 0, fl[o + 5] ?? 0, fl[o + 6] ?? 0, fl[o + 7] ?? 0],
    };
  }
  return res;
}

/** The placed drawings' layers (line ink): capsules, dots, blobs. */
export function vectorLayers(vo: VectorOut, nDots: number, nBlobs: number): InkLayer[] {
  const out: InkLayer[] = [];
  if (vo.nCaps) out.push({ kind: 'capsules', caps: vo.caps, count: vo.nCaps, gain: 1 });
  if (nDots)
    out.push({
      kind: 'sprites',
      atlas: 'dots',
      gain: 1,
      instances: instanceList(vo.dots, vo.dotsU, nDots),
    });
  if (nBlobs)
    out.push({
      kind: 'sprites',
      atlas: 'knots',
      gain: 1,
      instances: instanceList(vo.blobs, vo.blobsU, nBlobs),
    });
  return out;
}
