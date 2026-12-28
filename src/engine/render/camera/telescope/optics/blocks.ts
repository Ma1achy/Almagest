import type { Kernel } from './response';
import { broken } from '../../../../../core/result';
import { realTransfer, fft2dInPlace } from '../../optics';

export function integralImage({ flux, radius }: Kernel) {
  const n = 2 * radius + 2;
  const sums = new Float64Array(n * n);
  for (let y = 1; y < n; y++) {
    let row = 0;
    for (let x = 1; x < n; x++) {
      row += flux[(y - 1) * (n - 1) + x - 1]!;
      sums[y * n + x] = row + sums[(y - 1) * n + x]!;
    }
  }
  return sums;
}

export function transformSize(radius: number) {
  return Math.min(1024, Math.max(256, 2 ** Math.ceil(Math.log2(4 * radius))));
}

export function* kernelBlocks(k: Kernel, width: number, height: number, packedSize?: number, single = false) {
  const r = k.radius;
  const rx = Math.min(width - 1, r),
    ry = Math.min(height - 1, r);
  const partitioned = packedSize !== undefined;
  const n = packedSize ?? transformSize(Math.max(rx, ry));

  if (single && 2*r >= n) broken('Kernel exceeds the transform', RangeError);
  const halo = single ? r : n / 4;

  function centres(extent: number) {
    const offsets = [0];
    if (single) return offsets;
    const step = n / 2 + (partitioned ? 0 : 1);
    for (let i = step; i - n / 4 <= extent; i += step) offsets.push(-i, i);
    return offsets;
  }
  const lo = (c: number) => c - halo + Number(partitioned && c > 0);
  const hi = (c: number) => c + halo - Number(partitioned && c < 0);
  for (const cy of centres(ry))
    for (const cx of centres(rx)) {
      const re = new Float64Array(n * n);
      for (let y = Math.max(-ry, lo(cy)); y <= Math.min(ry, hi(cy)); y++)
        for (let x = Math.max(-rx, lo(cx)); x <= Math.min(rx, hi(cx)); x++)
          re[((y - cy + n) % n) * n + ((x - cx + n) % n)] = k.flux[(y + r) * (2 * r + 1) + x + r]!;
      if (!re.some((value) => value > 0)) continue;
      if (partitioned) {
        yield { cx, cy, n, otf: realTransfer(re, n), first: cx === 0 && cy === 0 };
        continue;
      }
      const im = new Float64Array(n * n);
      fft2dInPlace(re, im, n);
      const otf = new Float32Array(n * n * 2);
      for (let i = 0; i < n * n; i++) {
        otf[2 * i] = re[i]!;
        otf[2 * i + 1] = im[i]!;
      }
      yield { cx, cy, n, otf, first: cx === 0 && cy === 0 };
    }
}
