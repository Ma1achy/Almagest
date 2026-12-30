import { clamp } from '../../../../core/math/vec';
import { smoothstep01 } from '../../../../core/math/smooth';

export interface FogFlow {
  reducedGravityMS2: number;
  seaDepthM: number;
}

// source: cloud/planet-clouds-4 fog.rs, local inertia after Bates et al. 2010. Flux through each face in m²/s.
export function drainFog(flow: FogFlow, groundM: Float64Array, wet: Uint8Array, depthM: number,
  eastMS: number, northMS: number, cellM: number, surfaceM: number) {
  const side = Math.sqrt(groundM.length), centre = (groundM.length - 1) / 2;
  const { reducedGravityMS2, seaDepthM } = flow;
  const height = groundM.map((_, i) => seaDepthM ? wet[i] ? seaDepthM : 0 : depthM);
  const east = new Float64Array(height.length), north = new Float64Array(height.length);
  const speedMS = Math.hypot(eastMS, northMS);
  // source: a face update reaches one neighbour. Advance the dated column as far as the known terrain permits.
  for (let reach = 0; reach < (side - 1) / 2; reach++) {
    const waveMS = Math.sqrt(reducedGravityMS2 * Math.max(1, ...height));
    const dt = Math.min(60, 0.55 * cellM / (waveMS + speedMS + 1));
    const limit = 0.24 * cellM / dt;
    function flux(i: number, j: number, windMS: number, old: number) {
      const a = groundM[i]! + height[i]!, b = groundM[j]! + height[j]!;
      const depth = Math.max(a, b) - Math.max(groundM[i]!, groundM[j]!);
      if (depth < 0.05) return 0;
      const relative = windMS - old / depth;
      const push = reducedGravityMS2 * depth * (a - b) / cellM + 0.0035 * relative * Math.max(0.3, Math.abs(relative)) * 3;
      const drag = (0.035 + 0.6 / (depth + 6)) * (Math.abs(old) / depth + 0.2) / depth;
      return clamp((old + dt * push) / (1 + dt * drag), -limit * height[j]!, limit * height[i]!);
    }
    for (let i = 0; i < height.length; i++) {
      if (i % side + 1 < side) east[i] = flux(i, i + 1, eastMS, east[i]!);
      if (i + side < height.length) north[i] = flux(i, i + side, northMS, north[i]!);
    }
    for (let i = 0; i < height.length; i++) {
      const incoming = (i % side ? east[i - 1]! : 0) + (i >= side ? north[i - side]! : 0);
      height[i] = height[i]! + dt / cellM * (incoming - east[i]! - north[i]!);
      if (seaDepthM && wet[i]) height[i] = height[i]! + dt * (seaDepthM - height[i]!) / 2400;
    }
  }
  const slopeM = Math.max(Math.abs(groundM[centre + 1]! - groundM[centre - 1]!),
    Math.abs(groundM[centre + side]! - groundM[centre - side]!)) / 2;
  const local = height[centre]!;
  const speed = (through: Float64Array, stride: number) =>
    clamp((through[centre]! + through[centre - stride]!) / (2 * Math.max(3, local)), -14, 14);
  // source: cloud/planet-clouds-4 fog.rs, Fog::deep. A common free surface intersects the finer terrain.
  const lidM = groundM[centre]! + local;
  const deepestM = 2.5 * local + 20 * smoothstep01(0, 20, local);
  const resolvedM = clamp(lidM - surfaceM, 0, deepestM);
  return { depthM: resolvedM * smoothstep01(0, 0.1 * Math.min(300, slopeM), local),
    eastMS: speed(east, 1), northMS: speed(north, side) };
}
