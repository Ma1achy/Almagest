import { clamp } from '../../../../core/math/vec';
import { smoothstep01 } from '../../../../core/math/smooth';

export interface FogFlow {
  reducedGravityMS2: number;
  seaDepthM: number;
  eatMPerH?: number;
}

export interface FogPatch {
  readonly side: number;
  readonly depthM: Float32Array;
  readonly eastMS: Float32Array;
  readonly northMS: Float32Array;
  readonly lidM: Float32Array;
  readonly slopeM: Float32Array;
}

// source: cloud/planet-clouds-4 fog.rs, local inertia after Bates et al. 2010. Flux through each face in m²/s.
function advanceFog(flow: FogFlow, groundM: Float64Array, wet: Uint8Array, height: Float64Array,
  east: Float64Array, north: Float64Array, eastMS: number, northMS: number, cellM: number,
  side: number, makeMPerH: number, maxDt: number) {
  const { reducedGravityMS2, seaDepthM } = flow;
  const eatMPerH = flow.eatMPerH ?? 0;
  const speedMS = Math.hypot(eastMS, northMS);
  let deepest = 1;
  for (let i = 0; i < height.length; i++) if (height[i]! > deepest) deepest = height[i]!;
  const waveMS = Math.sqrt(reducedGravityMS2 * deepest);
  const dt = Math.min(maxDt, 0.55 * cellM / (waveMS + speedMS + 1));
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
    let next = height[i]! + dt / cellM * (incoming - east[i]! - north[i]!);
    if (seaDepthM) {
      if (wet[i]) next += dt * (seaDepthM - next) / 2400;
      else if (eatMPerH > 0) next -= dt * eatMPerH / 3600;
    } else if (makeMPerH > 0) {
      next += dt * makeMPerH / 3600 * (1 - wet[i]!);
      next -= dt * next * (0.02 + 0.03 * smoothstep01(150, 500, next)) / 3600 * 1.6;
    }
    height[i] = Math.max(0, next);
  }
  return dt;
}

// source: cloud/planet-clouds-4 fog.rs Fog::deep. A common free surface intersects the finer terrain.
function localDepth(lidM: number, depthM: number, slopeM: number, surfaceM: number) {
  const deepestM = 2.5 * depthM + 20 * smoothstep01(0, 20, depthM);
  const resolvedM = clamp(lidM - surfaceM, 0, deepestM);
  return resolvedM * smoothstep01(0, 0.1 * Math.min(300, slopeM), depthM);
}

export function solveFogPatch(flow: FogFlow, groundM: Float64Array, wet: Uint8Array, depthM: number,
  eastMS: number, northMS: number, cellM: number, hours: number): FogPatch {
  const side = Math.sqrt(groundM.length);
  const height = new Float64Array(groundM.length);
  const east = new Float64Array(height.length), north = new Float64Array(height.length);
  const makeMPerH = flow.seaDepthM ? 0 : hours > 0 ? depthM / hours : 0;
  for (let i = 0; i < height.length; i++) height[i] = flow.seaDepthM ? (wet[i] ? flow.seaDepthM : 0) : 0;
  let elapsedS = 0;
  const endS = Math.max(0, hours * 3600);
  while (elapsedS < endS) {
    elapsedS += advanceFog(flow, groundM, wet, height, east, north, eastMS, northMS, cellM, side, makeMPerH, Math.min(60, endS - elapsedS + 0.01));
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      if (i < 2 || j < 2 || i + 2 >= side || j + 2 >= side) {
        const o = j * side + i;
        height[o] = flow.seaDepthM ? Math.min(height[o]!, flow.seaDepthM) : height[o]! * 0.96;
      }
    }
  }
  const outDepth = new Float32Array(height.length), outEast = new Float32Array(height.length);
  const outNorth = new Float32Array(height.length), lidM = new Float32Array(height.length), slopeM = new Float32Array(height.length);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const o = j * side + i, h = height[o]!, denom = Math.max(3, h);
    outDepth[o] = h;
    outEast[o] = clamp((east[o]! + (i > 0 ? east[o - 1]! : 0)) / (2 * denom), -14, 14);
    outNorth[o] = clamp((north[o]! + (j > 0 ? north[o - side]! : 0)) / (2 * denom), -14, 14);
    lidM[o] = groundM[o]! + h;
    const gx = groundM[j * side + Math.min(side - 1, i + 1)]! - groundM[j * side + Math.max(0, i - 1)]!;
    const gy = groundM[Math.min(side - 1, j + 1) * side + i]! - groundM[Math.max(0, j - 1) * side + i]!;
    slopeM[o] = Math.min(300, Math.max(Math.abs(gx), Math.abs(gy)) / 2);
  }
  for (let pass = 0; pass < 2; pass++) {
    const sd = outDepth.slice(), se = outEast.slice(), sn = outNorth.slice();
    for (let j = 1; j < side - 1; j++) for (let i = 1; i < side - 1; i++) {
      const o = j * side + i;
      outDepth[o] = 0.5 * sd[o]! + 0.125 * (sd[o - 1]! + sd[o + 1]! + sd[o - side]! + sd[o + side]!);
      outEast[o] = 0.5 * se[o]! + 0.125 * (se[o - 1]! + se[o + 1]! + se[o - side]! + se[o + side]!);
      outNorth[o] = 0.5 * sn[o]! + 0.125 * (sn[o - 1]! + sn[o + 1]! + sn[o - side]! + sn[o + side]!);
    }
  }
  return { side, depthM: outDepth, eastMS: outEast, northMS: outNorth, lidM, slopeM };
}

export function fogAtPatch(patch: FogPatch, xCell: number, yCell: number, surfaceM: number) {
  const { side, depthM, eastMS, northMS, lidM, slopeM } = patch;
  const x = clamp(xCell, 0, side - 1.001), y = clamp(yCell, 0, side - 1.001);
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const o = j * side + i;
  const sample = (field: Float32Array) =>
    (field[o]! * (1 - a) + field[o + 1]! * a) * (1 - b)
    + (field[o + side]! * (1 - a) + field[o + side + 1]! * a) * b;
  return {
    depthM: localDepth(sample(lidM), sample(depthM), sample(slopeM), surfaceM),
    eastMS: sample(eastMS),
    northMS: sample(northMS),
  };
}

export function drainFog(flow: FogFlow, groundM: Float64Array, wet: Uint8Array, depthM: number,
  eastMS: number, northMS: number, cellM: number, surfaceM: number) {
  const side = Math.sqrt(groundM.length), centre = (groundM.length - 1) / 2;
  const height = groundM.map((_, i) => flow.seaDepthM ? wet[i] ? flow.seaDepthM : 0 : depthM);
  const east = new Float64Array(height.length), north = new Float64Array(height.length);
  // source: a face update reaches one neighbour. Advance the dated column as far as the known terrain permits.
  for (let reach = 0; reach < (side - 1) / 2; reach++) {
    advanceFog(flow, groundM, wet, height, east, north, eastMS, northMS, cellM, side, 0, 60);
  }
  const slopeM = Math.max(Math.abs(groundM[centre + 1]! - groundM[centre - 1]!),
    Math.abs(groundM[centre + side]! - groundM[centre - side]!)) / 2;
  const local = height[centre]!;
  const speed = (through: Float64Array, stride: number) =>
    clamp((through[centre]! + through[centre - stride]!) / (2 * Math.max(3, local)), -14, 14);
  return { depthM: localDepth(groundM[centre]! + local, local, slopeM, surfaceM),
    eastMS: speed(east, 1), northMS: speed(north, side) };
}
