import type { SurfacePass } from '../../matter/surface/picture.gpu';
import type { SurfaceRange } from '../../matter/surface/patches';
import type { FrameLight } from '../light/index';
import type { FlatView } from '../view';

export function surfacePass(light: FrameLight, vertices: GPUBuffer, wake: () => void,
  covered: (ranges: readonly SurfaceRange[]) => void, view: FlatView, hits = false): SurfacePass {
  const { bands, gain } = light;
  let exposure = light.exposure;
  return {
    bands, view, vertices, wake, covered, hits,
    get exposure() { return exposure; },
    meter(irradianceNmgy) {
      // source: Lambert's cosine law, a normal white card has radiance E / pi.
      if (irradianceNmgy > 0) exposure = gain * Math.PI / irradianceNmgy;
    },
  };
}
