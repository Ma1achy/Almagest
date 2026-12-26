/** How a point of light far over white is shown with a kernel: telescope-wings.wgsl adds the laws outside the kernel's square and takes their light from the source's own pixel. */
import type { Kernel } from '../../src/engine/camera/observe/psf';
import { wingAt, wingShare, type Wings } from '../../src/engine/camera/observe/wings';

/** Pixels a point of the shader's glare: its GRID. */
export const GLARE = 4;
/** Shares of the light in the pixels up to R from the source, row by row, for channel c. */
export function seen(k: Kernel, w: Wings, R: number, c = 1): Float64Array {
  const n = 2 * R + 1, out = new Float64Array(n * n);
  let far = wingShare(w, R, GLARE, c);
  for (let y = -R, o = 0; y <= R; y++) for (let x = -R; x <= R; x++, o++) {
    if (Math.max(Math.abs(x), Math.abs(y)) > k.radius) far += out[o] = wingAt(w, x, y, c);
    else out[o] = k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]!;
  }
  // Those past R too, so that kernels of all sizes are counted alike.
  out[(out.length - 1) / 2]! -= far;
  return out;
}
