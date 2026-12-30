import { expect, it } from 'vitest';
import { focusedSensorZMm, traceParaxialLens } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { traceRayThroughLens } from '../../../../../../src/engine/render/camera/lens/raytrace';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';

it('places the sensor where rays from the chosen distance converge, including a folded path', () => {
  for (const { surfaces } of Object.values(LENS_PRESCRIPTIONS)) {
    const clear = surfaces.map(surface => ({ ...surface, innerSemiDiameterMm: 0 }));
    const lens = traceParaxialLens(clear);
    for (const distanceM of [2, 10, Infinity]) {
      const sensorZMm = focusedSensorZMm(clear, lens, distanceM);
      const heightMm = 0.001;
      const slope = heightMm / (1000 * distanceM);
      const hit = traceRayThroughLens(clear, heightMm, 0, lens.entrancePupilZMm, slope, 0, 1, 587.56, undefined, sensorZMm);
      expect(hit.survived).toBe(true);
      expect(Math.abs(hit.sensorXMm)).toBeLessThan(1e-8);
      if (distanceM === Infinity) expect(sensorZMm).toBeCloseTo(lens.sensorZMm, 1);
    }
  }
});
