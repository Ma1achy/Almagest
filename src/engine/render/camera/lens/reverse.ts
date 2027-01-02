import type { PreparedRayTraceContext } from './raytrace';

export function reversed(context: PreparedRayTraceContext, entranceZMm: number): PreparedRayTraceContext {
  return {
    wavelengthNm: context.wavelengthNm, sensorZMm: entranceZMm,
    surfaces: [...context.surfaces].reverse(), zPos: [...context.zPos].reverse(),
    layers: [...context.layers].reverse(), before: [...context.after].reverse(), after: [...context.before].reverse(),
  };
}
