/** From the kernels a picture starts with to the finished ones, a little a frame: Gaussians, the true kernel's middle, the whole. */
import { NEAR_PX, draftKernels, telescopeKernels, type Kernel, type OpticalGrid } from '../camera/observe/psf';
import { computeCameraPixelScaleArcsec } from '../camera/camera-optics';
import { wingAt, wingsOf } from '../camera/observe/wings';
import type { KernelMaker } from './telescope-plan';

/** Steps of a fade, shares of the way: each a frame. */
const STEPS = [0.25, 0.5, 0.75];

/** A kernel as it is seen: outside its square the far wings are drawn by their laws (telescope-wings.ts). */
function widened(k: Kernel, radius: number, law: (x: number, y: number) => number): Kernel {
  if (k.radius >= radius) return k;
  const n = 2 * radius + 1, m = 2 * k.radius + 1, flux = new Float64Array(n * n), own = k.flux.reduce((a, v) => a + v, 0);
  if (!own) return { radius, flux };
  let out = 0;
  for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++)
    if (Math.max(Math.abs(x), Math.abs(y)) > k.radius) out += flux[(y + radius) * n + x + radius] = law(x, y);
  if (out > .5) {
    for (let i = 0; i < flux.length; i++) flux[i]! *= .5 / out;
    out = .5;
  }
  // Their light comes from the source's own pixel, as there: the first mixture then is the kernel alone, seen as before. A middle too faint for that gives evenly.
  const middle = k.radius * (m + 1), even = k.flux[middle]! / own < 2 * out;
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) flux[(y + radius - k.radius) * n + x + radius - k.radius] = k.flux[y * m + x]! / own * (even ? 1 - out : 1);
  if (!even) flux[radius * (n + 1)]! -= out;
  return { radius, flux };
}

export function mixed(from: KernelMaker, to: KernelMaker, share: number): KernelMaker {
  return (grid, reach) => {
    const a = from(grid, reach), b = to(grid, reach), radius = Math.max(...a.map(k => k.radius), ...b.map(k => k.radius));
    const laws = grid.farWings === false || grid.camera.virtualCamera || grid.supplements?.length ? undefined : wingsOf(grid.camera, grid.survey.wavelengthsUm, grid.pixelScaleArcsec ?? computeCameraPixelScaleArcsec(grid.camera));
    return a.map((k, c) => {
      const law = (x: number, y: number) => laws ? wingAt(laws, x, y, c) : 0, p = widened(k, radius, law).flux, q = widened(b[c]!, radius, law).flux;
      return { radius, flux: p.map((v, i) => v + share * (q[i]! - v)) };
    });
  };
}

/** The makers to draw with in turn until the whole is there, and the whole, each kernel computed once. */
export function* fadeIn(pupils: Map<string, Float32Array>): Generator<KernelMaker, KernelMaker> {
  const once = (f: KernelMaker): KernelMaker => { let key = '', made: Kernel[]; return (g, reach) => { const k = `${g.pixelScaleArcsec} ${reach}`; if (k !== key) { made = f(g, reach); key = k; } return made; }; };
  const rough = once(draftKernels), whole = once((g: OpticalGrid, reach) => telescopeKernels(g, reach, pupils));
  let small = false;
  const middle = once((g, reach) => { const k = telescopeKernels(g, Math.min(NEAR_PX, reach), pupils); small = k.every(band => band.radius < NEAR_PX); return k; });
  for (const s of STEPS) yield mixed(rough, middle, s);
  // One that ends inside its middle is whole already.
  if (small) return middle;
  yield middle;
  for (const s of STEPS) yield mixed(middle, whole, s);
  return whole;
}
