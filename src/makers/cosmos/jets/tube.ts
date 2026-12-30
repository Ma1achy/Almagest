import { clamp, cross, dot, len, scale, sub, unit } from '../../../core/math/vec';
import { smoothstep01 } from '../../../core/math/smooth';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { draw } from '../../../core/random/chain';
import {
  cofactorPullbackInPlace,
  domainWarp3Into,
  fluxTubeFieldInto,
  gradNoise3x3Into,
  gradNoiseValue3,
  gradNoiseValue3x3Into,
} from './noise';
import type { FlowShock, FlowTube, TubeNode } from './record';
import { ageingCutoff, relativisticBeaming } from './synchrotron';

export interface TubeBuildInput {
  readonly label: string;
  readonly radiation: FlowTube['radiation'];
  readonly seed: number;
  readonly points: readonly Vec3[];
  readonly radius: number | readonly number[];
  readonly amplitude: number | readonly number[];
  readonly twistRateRad?: number | readonly number[];
  readonly stretch?: number | readonly number[];
  readonly ageMyr?: number | readonly number[];
  readonly spineSpeedC?: number | readonly number[];
  readonly sheathSpeedC?: number | readonly number[];
  readonly poloidalField?: number | readonly number[];
  readonly toroidalField?: number | readonly number[];
  readonly edgeSoftness?: number | readonly number[];
  readonly patternSpeed?: number | readonly number[];
  readonly inverseComptonShare?: number | readonly number[];
  readonly kFloor?: number;
  readonly shocks?: readonly FlowShock[];
  readonly frequencyScale?: number;
  readonly warpStrength?: number;
  readonly edgeNoise?: number;
  readonly edgeFieldBoost?: number;
  readonly edgeTangential?: number;
  readonly sheathFieldBoost?: number;
  readonly threadScales?: readonly [number, number, number];
  readonly stepFraction?: number;
  readonly tubeLevel?: number;
  readonly tubeWidth?: number;
  readonly tubeSpread?: number;
  readonly patchLife?: number;
  readonly spectralIndex?: number;
  readonly breakBaseGHz?: number;
  readonly magneticMicroG?: number;
  readonly clumpStrength?: number;
  readonly hollowShare?: number;
  readonly fieldCap?: number;
  readonly flatFieldShare?: number;
  readonly shockYieldBase?: number;
}

export interface TubeSampleOutput {
  readonly scaledRadius: number;
  readonly localRadius: number;
  readonly nodeIndex: number;
  readonly channels: readonly [number, number, number];
  readonly molecularOrIc: number;
  readonly stokesQ: number;
  readonly stokesU: number;
}

const WARP_A = new Float64Array(12);
const WARP_B = new Float64Array(12);
const FIELD_B = new Float64Array(3);
const SHOCK_M = new Float64Array(12);
const SHOCK_R2 = new Float64Array(12);
const CLOUD_V = new Float64Array(3);
const SAMPLE_SCRATCH = new Float64Array(9);
const LOCATE_OUT = new Float64Array(3);
const BEAM_TANGENT: [number, number, number] = [0, 0, 1];
const BEAM_VIEW: [number, number, number] = [0, 1, 0];
const BEAM_FIELD: [number, number, number] = [0, 0, 0];

function broadcastSeries(value: number | readonly number[] | undefined, fallback: number, count: number): number[] {
  if (value === undefined) return new Array<number>(count).fill(fallback);
  if (typeof value === 'number') return new Array<number>(count).fill(value);
  return Array.from({ length: count }, (_, i) => value[Math.min(i, value.length - 1)] ?? fallback);
}

// source: jets-nuclei/field.py frames, parallel-transport double-reflection frame with zero twist.
export function doubleReflectionFrames(points: readonly Vec3[]): {
  readonly arcLengths: number[];
  readonly tangents: Vec3[];
  readonly normals: Vec3[];
} {
  const n = points.length;
  const arcLengths = new Array<number>(n).fill(0);
  const tangents = new Array<Vec3>(n);
  const normals = new Array<Vec3>(n);
  for (let i = 1; i < n; i++) {
    arcLengths[i] = arcLengths[i - 1]! + len(sub(points[i]!, points[i - 1]!));
  }
  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(n - 1, i + 1)]!;
    const diff = sub(next, prev);
    tangents[i] = len(diff) > 1e-12 ? unit(diff) : [0, 0, 1];
  }
  const t0 = tangents[0]!;
  const absX = Math.abs(t0[0]), absY = Math.abs(t0[1]), absZ = Math.abs(t0[2]);
  const axis: Vec3 = absX <= absY && absX <= absZ ? [1, 0, 0] : absY <= absZ ? [0, 1, 0] : [0, 0, 1];
  normals[0] = unit(cross(t0, axis));
  for (let i = 0; i < n - 1; i++) {
    const v1 = sub(points[i + 1]!, points[i]!);
    const c1 = dot(v1, v1);
    const nPrev = normals[i]!;
    const tPrev = tangents[i]!;
    const rL = c1 > 1e-30 ? sub(nPrev, scale(v1, (2 * dot(v1, nPrev)) / c1)) : nPrev;
    const tL = c1 > 1e-30 ? sub(tPrev, scale(v1, (2 * dot(v1, tPrev)) / c1)) : tPrev;
    const v2 = sub(tangents[i + 1]!, tL);
    const c2 = dot(v2, v2);
    const nextN = c2 > 1e-30 ? sub(rL, scale(v2, (2 * dot(v2, rL)) / c2)) : rL;
    normals[i + 1] = len(nextN) > 1e-12 ? unit(nextN) : nPrev;
  }
  return { arcLengths, tangents, normals };
}

// source: jets-nuclei/sources.py wander, sum of three helical kink modes growing along flow.
export function helicalWander(
  coords: readonly number[],
  seed: number,
  amplitude: number,
  wavelength: number,
  growthExponent = 1,
): { readonly offsetX: number[]; readonly offsetY: number[] } {
  const n = coords.length;
  const maxZ = Math.max(coords[n - 1] ?? 1, 1e-9);
  const offsetX = new Array<number>(n).fill(0);
  const offsetY = new Array<number>(n).fill(0);
  const modes: readonly (readonly [number, number])[] = [[1, 1], [1.9, 0.45], [3.4, 0.2]];
  for (let m = 0; m < modes.length; m++) {
    const [k, a] = modes[m]!;
    const phase = draw(seed, 'jet.wander.p', m) * 2 * Math.PI;
    const sign = draw(seed, 'jet.wander.m', m) < 0.5 ? -1 : 1;
    const w = (2 * Math.PI * k) / Math.max(wavelength, 1e-6);
    const cosP = Math.cos(phase);
    const sinP = Math.sin(phase);
    for (let i = 0; i < n; i++) {
      const z = coords[i]!;
      offsetX[i]! += a * (Math.cos(w * z + phase) - cosP);
      offsetY[i]! += sign * a * (Math.sin(w * z + phase) - sinP);
    }
  }
  for (let i = 0; i < n; i++) {
    const env = amplitude * Math.pow(Math.max(0, coords[i]! / maxZ), growthExponent);
    offsetX[i]! *= env;
    offsetY[i]! *= env;
  }
  return { offsetX, offsetY };
}

// source: jets-nuclei/field.py tube, builds an interpolated parallel-transport tube record.
export function buildFlowTube(input: TubeBuildInput): FlowTube {
  const n = input.points.length;
  const { arcLengths, tangents, normals } = doubleReflectionFrames(input.points);
  const radii = broadcastSeries(input.radius, 1, n);
  const maxRadius = Math.max(...radii, 1e-9);
  const amplitudes = broadcastSeries(input.amplitude, 1, n);
  const twistRates = broadcastSeries(input.twistRateRad, 0, n);
  const stretches = broadcastSeries(input.stretch, 2.5, n);
  const ages = broadcastSeries(input.ageMyr, 0, n);
  const spines = broadcastSeries(input.spineSpeedC, 0, n);
  const sheaths = broadcastSeries(input.sheathSpeedC, 0, n);
  const poloidals = broadcastSeries(input.poloidalField, 0, n);
  const toroidals = broadcastSeries(input.toroidalField, 0, n);
  const softnesses = broadcastSeries(input.edgeSoftness, 0.25, n);
  const patterns = broadcastSeries(input.patternSpeed, 0, n);
  const icShares = broadcastSeries(input.inverseComptonShare, 1, n);
  const kFloor = input.kFloor ?? 0;

  const stretchRates = radii.map((r, i) => 1 / (stretches[i]! * Math.max(r, kFloor * maxRadius, 1e-9)));
  const twists = new Array<number>(n).fill(0);
  const stretchCoords = new Array<number>(n).fill(0);
  const radiusSlopes = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) {
    const ds = arcLengths[i]! - arcLengths[i - 1]!;
    twists[i] = twists[i - 1]! + 0.5 * (twistRates[i]! + twistRates[i - 1]!) * ds;
    stretchCoords[i] = stretchCoords[i - 1]! + 0.5 * (stretchRates[i]! + stretchRates[i - 1]!) * ds;
  }
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - 1);
    const hi = Math.min(n - 1, i + 1);
    const ds = Math.max(arcLengths[hi]! - arcLengths[lo]!, 1e-9);
    radiusSlopes[i] = clamp((radii[hi]! - radii[lo]!) / ds, -0.7, 0.7);
  }
  // source: jets-nuclei.md section 11, gently limit local radius against tight curve bends without introducing step discontinuities.
  const rawSafeRadii = radii.map((r, i) => {
    if (i === 0 || i === n - 1) return r;
    const ds = Math.max(arcLengths[i + 1]! - arcLengths[i - 1]!, 1e-9);
    const dTan = len(sub(tangents[i + 1]!, tangents[i - 1]!));
    const curvature = dTan / ds;
    if (curvature > 1e-6) {
      const limit = 0.92 / curvature;
      return limit < r ? (r * limit) / Math.hypot(r, limit) * 1.35 : r;
    }
    return r;
  });
  const safeRadii = rawSafeRadii.map((r, i) => {
    if (i === 0 || i === n - 1) return r;
    return 0.25 * rawSafeRadii[i - 1]! + 0.5 * r + 0.25 * rawSafeRadii[i + 1]!;
  });

  const nodes: TubeNode[] = Array.from({ length: n }, (_, i) => ({
    position: input.points[i]!,
    tangent: tangents[i]!,
    normal: normals[i]!,
    radius: safeRadii[i]!,
    radiusSlope: radiusSlopes[i]!,
    arcLength: arcLengths[i]!,
    twistRad: twists[i]!,
    twistRateRad: twistRates[i]!,
    stretchCoord: stretchCoords[i]!,
    stretchRate: stretchRates[i]!,
    amplitude: amplitudes[i]!,
    ageMyr: ages[i]!,
    spineSpeedC: spines[i]!,
    sheathSpeedC: sheaths[i]!,
    poloidalField: poloidals[i]!,
    toroidalField: toroidals[i]!,
    edgeSoftness: softnesses[i]!,
    patternSpeed: patterns[i]!,
    inverseComptonShare: icShares[i]!,
  }));

  const sortedShocks = [...(input.shocks ?? [])].sort((a, b) => a.arcLength - b.arcLength).slice(0, 48);
  return {
    label: input.label,
    radiation: input.radiation,
    seed: input.seed,
    nodes,
    shocks: sortedShocks,
    frequencyScale: input.frequencyScale ?? 2.4,
    warpStrength: input.warpStrength ?? 0.55,
    edgeNoise: input.edgeNoise ?? 0.12,
    edgeFieldBoost: input.edgeFieldBoost ?? 0.8,
    edgeTangential: input.edgeTangential ?? 0.8,
    sheathFieldBoost: input.sheathFieldBoost ?? 0.35,
    threadScales: input.threadScales ?? [1, 0.62, 0.38],
    stepFraction: input.stepFraction ?? 0.022,
    tubeLevel: input.tubeLevel ?? 0.30,
    tubeWidth: input.tubeWidth ?? 0.17,
    tubeSpread: input.tubeSpread ?? 1.0,
    patchLife: input.patchLife ?? 0,
    spectralIndex: input.spectralIndex ?? 0.65,
    breakBaseGHz: input.breakBaseGHz ?? 1,
    magneticMicroG: input.magneticMicroG ?? 20,
    clumpStrength: input.clumpStrength ?? 0.5,
    hollowShare: input.hollowShare ?? 0,
    fieldCap: input.fieldCap ?? 6,
    flatFieldShare: input.flatFieldShare ?? 0.05,
    shockYieldBase: input.shockYieldBase ?? 1.0,
  };
}

function locateOnTubeInto(
  nodes: readonly TubeNode[],
  x: number,
  y: number,
  z: number,
  hint: number,
  out: Float64Array,
): void {
  const n = nodes.length;
  let bestDist2 = Infinity;
  let best = 0;
  if (hint >= 0) {
    const lo = Math.max(0, hint - 6);
    const hi = Math.min(n, hint + 7);
    for (let i = lo; i < hi; i++) {
      const p = nodes[i]!.position;
      const dx = x - p[0], dy = y - p[1], dz = z - p[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDist2) { bestDist2 = d2; best = i; }
    }
  } else {
    for (let i = 0; i < n; i += 6) {
      const p = nodes[i]!.position;
      const dx = x - p[0], dy = y - p[1], dz = z - p[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDist2) { bestDist2 = d2; best = i; }
    }
    const lo = Math.max(0, best - 5);
    const hi = Math.min(n, best + 6);
    for (let i = lo; i < hi; i++) {
      const p = nodes[i]!.position;
      const dx = x - p[0], dy = y - p[1], dz = z - p[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDist2) { bestDist2 = d2; best = i; }
    }
  }
  let idx = Math.min(best, n - 2);
  let last = 0;
  let g0 = 0, g1 = 0;
  for (let step = 0; step < 24; step++) {
    const a = nodes[idx]!, b = nodes[idx + 1]!;
    g0 = (x - a.position[0]) * a.tangent[0] + (y - a.position[1]) * a.tangent[1] + (z - a.position[2]) * a.tangent[2];
    g1 = (x - b.position[0]) * b.tangent[0] + (y - b.position[1]) * b.tangent[1] + (z - b.position[2]) * b.tangent[2];
    if (g0 < 0 && idx > 0 && last <= 0) { idx--; last = -1; continue; }
    if (g1 > 0 && idx < n - 2 && last >= 0) { idx++; last = 1; continue; }
    break;
  }
  const denom = g0 - g1;
  out[0] = idx;
  out[1] = Math.abs(denom) > 1e-30 ? g0 / denom : 0;
  out[2] = Math.sqrt(bestDist2);
}

// source: jets-nuclei/field.py locate, nearest node plane bracket with coarse stride and hint.
export function locateOnTube(
  nodes: readonly TubeNode[],
  x: number,
  y: number,
  z: number,
  hint = -1,
): { readonly index: number; readonly fraction: number; readonly distance: number } {
  locateOnTubeInto(nodes, x, y, z, hint, LOCATE_OUT);
  return { index: LOCATE_OUT[0]!, fraction: LOCATE_OUT[1]!, distance: LOCATE_OUT[2]! };
}

function writeZero(out: Float64Array, scaledRadius: number, localRadius: number, nodeIndex: number): void {
  out[0] = scaledRadius;
  out[1] = localRadius;
  out[2] = nodeIndex;
  out[3] = 0;
  out[4] = 0;
  out[5] = 0;
  out[6] = 0;
  out[7] = 0;
  out[8] = 0;
}

// source: jets-nuclei/field.py & yso.py, zero-allocation per-sample tube evaluator writing into out[0..8].
export function sampleFlowTubeInto(
  tube: FlowTube,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  timeUnit: number,
  frequenciesGHz: readonly [number, number, number],
  rx: number,
  ry: number,
  rz: number,
  ux: number,
  uy: number,
  uz: number,
  hint: number,
  out: Float64Array,
  shellOnly = false,
): void {
  const nodes = tube.nodes;
  const n = nodes.length;
  locateOnTubeInto(nodes, x, y, z, hint, LOCATE_OUT);
  const idx = LOCATE_OUT[0]!;
  const rawFrac = LOCATE_OUT[1]!;
  const dist = LOCATE_OUT[2]!;
  if ((idx === 0 && rawFrac < 0) || (idx === n - 2 && rawFrac > 1)) {
    writeZero(out, 9, dist, idx);
    return;
  }
  const f = rawFrac < 0 ? 0 : rawFrac > 1 ? 1 : rawFrac;
  const g = 1 - f;
  const a = nodes[idx]!, b = nodes[idx + 1]!;
  const localRadius = g * a.radius + f * b.radius;
  const totalLen = Math.max(nodes[n - 1]!.arcLength, 1);
  const maxReach = tube.radiation === 'shock-lines' ? Math.max(8.5 * localRadius, totalLen * 0.24) : 2.3 * localRadius;
  if (dist > maxReach + (b.arcLength - a.arcLength)) {
    writeZero(out, 9, 0.7 * Math.max(dist - 1.7 * localRadius, 0.1 * localRadius), idx);
    return;
  }
  let tx = g * a.tangent[0] + f * b.tangent[0];
  let ty = g * a.tangent[1] + f * b.tangent[1];
  let tz = g * a.tangent[2] + f * b.tangent[2];
  const tInv = 1 / Math.max(Math.hypot(tx, ty, tz), 1e-30);
  tx *= tInv; ty *= tInv; tz *= tInv;

  let nx = g * a.normal[0] + f * b.normal[0];
  let ny = g * a.normal[1] + f * b.normal[1];
  let nz = g * a.normal[2] + f * b.normal[2];
  const nt = nx * tx + ny * ty + nz * tz;
  nx -= nt * tx; ny -= nt * ty; nz -= nt * tz;
  const nInv = 1 / Math.max(Math.hypot(nx, ny, nz), 1e-30);
  nx *= nInv; ny *= nInv; nz *= nInv;

  const bx = ty * nz - tz * ny;
  const by = tz * nx - tx * nz;
  const bz = tx * ny - ty * nx;

  const relX = x - (g * a.position[0] + f * b.position[0]);
  const relY = y - (g * a.position[1] + f * b.position[1]);
  const relZ = z - (g * a.position[2] + f * b.position[2]);
  const offA = relX * nx + relY * ny + relZ * nz;
  const offB = relX * bx + relY * by + relZ * bz;
  const rho = Math.hypot(offA, offB);
  const q = rho / Math.max(localRadius, 1e-12);
  const arcS = g * a.arcLength + f * b.arcLength;

  if (tube.radiation === 'shock-lines') {
    sampleShockTubeInto(tube, arcS, offA, offB, localRadius, q, idx, out, shellOnly);
    return;
  }
  if (q > 1.85) {
    writeZero(out, q, Math.max(rho - 1.55 * localRadius, 0.1 * localRadius), idx);
    return;
  }

  const twist = g * a.twistRad + f * b.twistRad;
  const dTwist = g * a.twistRateRad + f * b.twistRateRad;
  const zeta = g * a.stretchCoord + f * b.stretchCoord;
  const dZeta = g * a.stretchRate + f * b.stretchRate;
  const dRadius = g * a.radiusSlope + f * b.radiusSlope;
  const soft = Math.max(g * a.edgeSoftness + f * b.edgeSoftness, 1e-3);
  const vp = g * a.patternSpeed + f * b.patternSpeed;
  const cosT = Math.cos(twist), sinT = Math.sin(twist);
  const ar = (cosT * offA + sinT * offB) / localRadius;
  const br = (-sinT * offA + cosT * offB) / localRadius;

  const zFlow = zeta - vp * timeUnit * dZeta;
  const w0 = gradNoiseValue3(0.95 * ar + 5, 0.95 * br, 0.82 * zFlow, tube.seed + 90);
  const w1 = gradNoiseValue3(2.2 * ar, 2.2 * br + 3, 1.85 * zeta + 1.15 * w0, tube.seed + 91);
  const w2 = tube.edgeNoise > 0
    ? gradNoiseValue3(5.2 * ar + w1, 5.2 * br, 3.8 * zeta + 1.5 * w0, tube.seed + 92)
    : 0;
  const edgeDisrupt = tube.edgeNoise * (0.72 + 0.75 * Math.min(soft, 1.0));
  const qeRaw = q * (1 + edgeDisrupt * (1.28 * w0 + 0.58 * (0.34 - 1.35 * Math.abs(w1)) + 0.08 * w2));
  const edge = smoothstep01(0, 1, (1 - qeRaw) / soft + 0.5);
  if (edge <= 0) {
    writeZero(out, Math.max(q, 1.001), localRadius, idx);
    return;
  }
  const qe = qeRaw < 1 ? qeRaw : 1;

  const freq = tube.frequencyScale;
  const u0 = ar * freq, u1 = br * freq, u2 = zeta * freq;
  const ja0 = (freq * cosT) / localRadius;
  const ja1 = (freq * sinT) / localRadius;
  const ja2 = freq * (dTwist * br - (ar * dRadius) / localRadius);
  const jb0 = (-freq * sinT) / localRadius;
  const jb1 = (freq * cosT) / localRadius;
  const jb2 = freq * (-dTwist * ar - (br * dRadius) / localRadius);
  const jc2 = freq * dZeta;

  let sum0 = 0, sum1 = 0, sum2 = 0;
  const invRho = 1 / Math.max(rho, 1e-30);
  const qa = offA * invRho, qb = offB * invRho;
  const scales = tube.threadScales;
  const rOverF2 = (localRadius / freq) * (localRadius / freq);
  for (let octave = 0; octave < 3; octave++) {
    const octaveAmp = scales[octave]!;
    if (octaveAmp <= 0) continue;
    const phases = tube.patchLife > 0 ? 2 : 1;
    const mul = octave === 0 ? 1 : octave === 1 ? 2.15 : 4.6;
    const widthMul = octave === 0 ? 1.75 : octave === 1 ? 1.25 : 1.45;
    for (let ph = 0; ph < phases; ph++) {
      let wt = 1;
      let patchSeed = tube.seed + 300 * octave;
      let shift = vp * (1 - 0.45 * q * q) * 0.35;
      let gShift = (-0.9 * q * vp * 0.35) / localRadius;
      if (tube.patchLife > 0) {
        const tt = timeUnit / tube.patchLife + 0.5 * ph + 0.23 * octave;
        const fl = Math.floor(tt);
        const ageU = tt - fl;
        wt = Math.sin(Math.PI * ageU);
        patchSeed = tube.seed + 300 * octave + 7919 * (fl * 2 + ph);
        shift = vp * (1 - 0.45 * q * q) * (ageU - 0.5) * tube.patchLife;
        gShift = (-0.9 * q * vp * (ageU - 0.5) * tube.patchLife) / localRadius;
      }
      const z2 = u2 - jc2 * shift;
      const jc0 = -jc2 * gShift * qa;
      const jc1 = -jc2 * gShift * qb;
      domainWarp3Into(u0 * 0.62 * mul, u1 * 0.62 * mul, z2 * 0.62 * mul, patchSeed + 40, tube.warpStrength, WARP_A);
      const iw = 1 / 0.62;
      domainWarp3Into(WARP_A[0]! * iw * 1.9, WARP_A[1]! * iw * 1.9, WARP_A[2]! * iw * 1.9, patchSeed + 50, tube.warpStrength * 0.6, WARP_B);
      if (fluxTubeFieldInto(WARP_B[0]! / 1.9, WARP_B[1]! / 1.9, WARP_B[2]! / 1.9, patchSeed, tube.tubeLevel, tube.tubeWidth * widthMul, tube.tubeSpread, FIELD_B)) {
        cofactorPullbackInPlace(WARP_B, FIELD_B);
        cofactorPullbackInPlace(WARP_A, FIELD_B);
        const p0 = FIELD_B[0]!, p1 = FIELD_B[1]!, p2 = FIELD_B[2]!;
        const c0 = p0 * (jb1 * jc2 - jb2 * jc1) + p1 * (jc1 * ja2 - jc2 * ja1) + p2 * (ja1 * jb2 - ja2 * jb1);
        const c1 = p0 * (jb2 * jc0 - jb0 * jc2) + p1 * (jc2 * ja0 - jc0 * ja2) + p2 * (ja2 * jb0 - ja0 * jb2);
        const c2 = p0 * (jb0 * jc1 - jb1 * jc0) + p1 * (jc0 * ja1 - jc1 * ja0) + p2 * (ja0 * jb1 - ja1 * jb0);
        const scaleFactor = wt * octaveAmp * rOverF2;
        sum0 += scaleFactor * c0;
        sum1 += scaleFactor * c1;
        sum2 += scaleFactor * c2;
      }
    }
  }

  const bp = g * a.poloidalField + f * b.poloidalField;
  const bt = g * a.toroidalField + f * b.toroidalField;
  const edgeRing = Math.exp(-(((1 - qe) / 0.18) ** 2));
  // source: jets-nuclei.md section 8, symmetric sheath field enhancement produces limb-brightening on both edges.
  const sheathBoost = 1 + (tube.edgeFieldBoost + tube.sheathFieldBoost) * edgeRing;
  const radialOut = (sum0 * offA + sum1 * offB) * invRho * tube.edgeTangential * edgeRing;
  let f0 = sheathBoost * (sum0 - radialOut * offA * invRho) - bt * q * offB * invRho;
  let f1 = sheathBoost * (sum1 - radialOut * offB * invRho) + bt * q * offA * invRho;
  let f2 = sheathBoost * sum2 + bp * (1 + tube.sheathFieldBoost * edgeRing);
  const capScale = 1 / Math.sqrt(1 + (f0 * f0 + f1 * f1 + f2 * f2) / (tube.fieldCap * tube.fieldCap));
  f0 *= capScale; f1 *= capScale; f2 *= capScale;

  BEAM_TANGENT[0] = tx; BEAM_TANGENT[1] = ty; BEAM_TANGENT[2] = tz;
  BEAM_VIEW[0] = vx; BEAM_VIEW[1] = vy; BEAM_VIEW[2] = vz;
  BEAM_FIELD[0] = f0 * nx + f1 * bx + f2 * tx;
  BEAM_FIELD[1] = f0 * ny + f1 * by + f2 * ty;
  BEAM_FIELD[2] = f0 * nz + f1 * bz + f2 * tz;

  const betaSpine = g * a.spineSpeedC + f * b.spineSpeedC;
  const betaSheath = g * a.sheathSpeedC + f * b.sheathSpeedC;
  const beta = betaSpine + (betaSheath - betaSpine) * Math.min(1, q * q);
  const beam = relativisticBeaming(BEAM_TANGENT, BEAM_VIEW, BEAM_FIELD, beta);

  let amp = (g * a.amplitude + f * b.amplitude) * edge * (1 - tube.hollowShare * Math.exp(-((qe / 0.55) ** 2)));
  if (tube.clumpStrength > 0) {
    // source: jets-2.md section 2, 3D domain-warped rolled cloud body with turbulent billows and piled-up compression folds.
    const zCloud = zFlow * 0.85;
    gradNoiseValue3x3Into(0.95 * ar + 17, 0.95 * br - 11, 0.95 * zCloud, tube.seed + 68, CLOUD_V);
    const wx = 1.05 * ar + 0.82 * CLOUD_V[0]!;
    const wy = 1.05 * br + 0.82 * CLOUD_V[1]!;
    const wz = 1.05 * zCloud + 0.82 * CLOUD_V[2]!;
    const billow0 = gradNoiseValue3(wx + 40, wy, wz, tube.seed + 70);
    const billow1 = gradNoiseValue3(2.15 * wx + 1.1 * billow0, 2.15 * wy + 9, 2.15 * wz + 0.9 * w0, tube.seed + 71);
    const billow2 = gradNoiseValue3(4.2 * wx + billow1, 4.2 * wy - 5, 4.2 * wz + billow0, tube.seed + 72);
    const foldSheet = Math.exp(-(((billow0 - 0.14) / 0.22) ** 2)) * smoothstep01(-0.35, 0.45, billow1 + 0.35 * w0);
    const outerPile = smoothstep01(0.28, 0.92, qe) * (1 - smoothstep01(0.92, 1.0, qe) * 0.35);
    amp *= Math.exp(tube.clumpStrength * (1.55 * billow0 + 0.85 * billow1 + 0.32 * billow2))
      * (1 + (0.65 + 0.95 * outerPile) * tube.edgeFieldBoost * foldSheet);
  }

  let shockGain = 0;
  let shockFresh = 0;
  for (let h = 0; h < tube.shocks.length; h++) {
    const sh = tube.shocks[h]!;
    if (sh.strength <= 0) continue;
    const shapeTerm = sh.coneSlope < 0 ? Math.sqrt(q * q + 0.02) : q * q;
    const d = (arcS - sh.arcLength) / localRadius + sh.coneSlope * shapeTerm + sh.wobble * (w0 + 0.6 * w1);
    if (d > 12 * sh.decayDown || d < -8 * sh.decayUp) continue;
    let k = d < 0 ? Math.exp(d / sh.decayUp) : Math.exp(-d / sh.decayDown);
    if (sh.innerRadiusShare > 0) k *= Math.exp(-((q / sh.innerRadiusShare) ** 4));
    shockGain += sh.strength * k;
    if (k > shockFresh) shockFresh = k;
  }
  const yieldScale = tube.shockYieldBase + (1 - tube.shockYieldBase) * clamp(shockFresh, 0, 1);
  amp *= (1 + shockGain) * Math.max(yieldScale, tube.shockYieldBase);

  const alpha = tube.spectralIndex;
  const bFlat2 = tube.flatFieldShare;
  const bEffPerp2 = beam.bPerpSquared + bFlat2 * 0.667;
  const jBase = amp * Math.pow(Math.max(bEffPerp2, 0), 0.5 * (1 + alpha)) * Math.pow(beam.doppler, 2 + alpha);

  const localAge = (g * a.ageMyr + f * b.ageMyr) * Math.exp(1.25 * w0 + 0.55 * w1) * (1 - Math.min(shockFresh, 0.98));
  let logBreak = 9;
  if (localAge > 0 && tube.breakBaseGHz > 0) {
    const bEff = Math.max(beam.bTotalSquared + bFlat2 * 2.2, 1e-12);
    logBreak = Math.log10(tube.breakBaseGHz) + 0.5 * Math.log10(bEff) - 2 * Math.log10(localAge) + Math.log10(beam.doppler);
  }
  const f0G = frequenciesGHz[0], f1G = frequenciesGHz[1], f2G = frequenciesGHz[2];
  const ch0 = jBase * Math.pow(f0G, -alpha) * (localAge > 0 ? ageingCutoff(Math.log10(f0G) - logBreak, alpha) : 1);
  const ch1 = jBase * Math.pow(f1G, -alpha) * (localAge > 0 ? ageingCutoff(Math.log10(f1G) - logBreak, alpha) : 1);
  const ch2 = jBase * Math.pow(f2G, -alpha) * (localAge > 0 ? ageingCutoff(Math.log10(f2G) - logBreak, alpha) : 1);
  const ic = (g * a.inverseComptonShare + f * b.inverseComptonShare) * amp * Math.pow(beam.doppler, 3 + 2 * alpha);

  let stokesQ = 0, stokesU = 0;
  if (beam.bPerpSquared > 1e-24) {
    const pv = beam.bPerpVec;
    const kv = pv[0] * vx + pv[1] * vy + pv[2] * vz;
    const px = pv[0] - kv * vx, py = pv[1] - kv * vy, pz = pv[2] - kv * vz;
    const e1 = px * rx + py * ry + pz * rz;
    const e2 = px * ux + py * uy + pz * uz;
    const norm = (jBase * Math.pow(f0G, -alpha) * (beam.bPerpSquared / Math.max(bEffPerp2, 1e-30))) / Math.max(e1 * e1 + e2 * e2, 1e-30);
    stokesQ = norm * (e2 * e2 - e1 * e1);
    stokesU = -2 * norm * e1 * e2;
  }
  out[0] = q;
  out[1] = localRadius;
  out[2] = idx;
  out[3] = ch0;
  out[4] = ch1;
  out[5] = ch2;
  out[6] = ic;
  out[7] = stokesQ;
  out[8] = stokesU;
}

// source: jets-nuclei/field.py & yso.py, unified per-sample tube evaluator for both synchrotron and radiative shock lines.
export function sampleFlowTube(
  tube: FlowTube,
  point: Vec3,
  viewToEye: Vec3,
  timeUnit: number,
  frequenciesGHz: readonly [number, number, number],
  screenRight: Vec3,
  screenUp: Vec3,
  hint = -1,
): TubeSampleOutput {
  sampleFlowTubeInto(
    tube,
    point[0], point[1], point[2],
    viewToEye[0], viewToEye[1], viewToEye[2],
    timeUnit,
    frequenciesGHz,
    screenRight[0], screenRight[1], screenRight[2],
    screenUp[0], screenUp[1], screenUp[2],
    hint,
    SAMPLE_SCRATCH,
  );
  return {
    scaledRadius: SAMPLE_SCRATCH[0]!,
    localRadius: SAMPLE_SCRATCH[1]!,
    nodeIndex: SAMPLE_SCRATCH[2]!,
    channels: [SAMPLE_SCRATCH[3]!, SAMPLE_SCRATCH[4]!, SAMPLE_SCRATCH[5]!],
    molecularOrIc: SAMPLE_SCRATCH[6]!,
    stokesQ: SAMPLE_SCRATCH[7]!,
    stokesU: SAMPLE_SCRATCH[8]!,
  };
}

// source: jets-nuclei/yso.py & jets-2/scenes.py, closed driven outflow shell with turbulent knots, concentric inner shells and crisp blue-white tips.
function sampleShockTubeInto(
  tube: FlowTube,
  arcS: number,
  offA: number,
  offB: number,
  localRadius: number,
  qBeam: number,
  nodeIndex: number,
  out: Float64Array,
  shellOnly = false,
): void {
  const totalLen = Math.max(tube.nodes[tube.nodes.length - 1]!.arcLength, 1);
  const sFrac = clamp(arcS / totalLen, 0, 1);
  let ha = 0, s2 = 0, o3 = 0, h2 = 0;

  // source: live-jets--beside-reference.png bottom & Ray et al. 2023 HH 211, sleek hollow closed knotted molecular spindle with slender nested horizontal inner bow-bubbles and sharp blue-white tips.
  const tipPinch = 1 - smoothstep01(0.88, 1.0, sFrac);
  const spindle = Math.pow(Math.max(0.018 * tipPinch, Math.sin(Math.PI * Math.pow(sFrac, 0.78))), 0.82);
  const shellRadius = Math.max(localRadius * 0.85 * (0.25 + 0.75 * tipPinch), totalLen * 0.096 * spindle);
  const rho = Math.hypot(offA, offB);
  const qShell = rho / Math.max(shellRadius, 1e-6);
  if (qShell < 1.48 && sFrac > 0.012 && sFrac < 0.999) {
    const uShell = offA / Math.max(shellRadius, 1);
    const vShell = offB / Math.max(shellRadius, 1);
    gradNoiseValue3x3Into(uShell * 2.6, vShell * 2.6, sFrac * 20, tube.seed + 501, CLOUD_V);
    const n0 = CLOUD_V[0]!, n1 = CLOUD_V[1]!, n2 = CLOUD_V[2]!;
    const fine = gradNoiseValue3(uShell * 6.8 + n0, vShell * 6.8 + n1, sFrac * 46 + n2, tube.seed + 509);
    const qWarp = qShell * (1 + 0.25 * n0 + 0.14 * fine);
    const outerWall = Math.exp(-(((qWarp - 0.91) / 0.11) ** 2));
    const innerWisps = 0.06 * Math.exp(-(((qWarp - 0.60) / 0.20) ** 2));
    const knots = Math.exp(2.45 * n1 + 1.65 * fine - 1.15);
    const wingRise = 0.20 + 1.45 * smoothstep01(0.34, 0.84, sFrac);
    const outerEnv = smoothstep01(0.05, 0.18, sFrac) * (1 - smoothstep01(0.96, 1.0, sFrac)) * wingRise;
    const driven = (outerWall + innerWisps) * knots * outerEnv;
    const midShock = smoothstep01(0.36, 0.82, sFrac);
    const tipZone = smoothstep01(0.75, 0.96, sFrac);
    const hotTip = smoothstep01(0.84, 0.995, sFrac) * Math.exp(-((qWarp / 0.56) ** 2)) * (1 - smoothstep01(0.985, 1.0, sFrac));
    ha += driven * (0.14 + 1.55 * midShock);
    s2 += driven * (0.30 + 0.45 * midShock);
    h2 += driven * (1.35 * (1 - 0.62 * tipZone) + 0.40 * outerWall * (1 - 0.45 * midShock));
    o3 += driven * (0.06 + 2.6 * tipZone) + 7.5 * hotTip * Math.exp(0.95 * n1);

    // source: live-jets--beside-reference.png bottom, delicate thin copper-amber nested horizontal inner bow-shock rims hugging the core jet.
    if (sFrac > 0.015 && sFrac < 0.28) {
      const bubbles: readonly [number, number, number][] = [
        [0.088, 0.0150, 4.6],
        [0.162, 0.0230, 2.8],
        [0.245, 0.0335, 1.1],
      ];
      for (let bIdx = 0; bIdx < bubbles.length; bIdx++) {
        const [sTip, rFrac, amp] = bubbles[bIdx]!;
        const rMax = totalLen * rFrac;
        if (rho > rMax * 1.30 || sFrac > sTip * 1.12) continue;
        const uOval = (sFrac - 0.52 * sTip) / (0.48 * sTip);
        const vOval = rho / Math.max(rMax, 1e-6);
        const dOval = Math.hypot(uOval, vOval) - 1;
        if (Math.abs(dOval) < 0.24) {
          const noseWeight = 0.28 + 0.92 * smoothstep01(-0.25, 0.88, uOval);
          const starGap = smoothstep01(0.015, 0.034, sFrac);
          const rim = Math.exp(-((dOval / 0.058) ** 2)) * noseWeight * starGap;
          const bVal = amp * rim * (0.60 + 0.40 * Math.exp(0.95 * n1));
          h2 += bVal * 2.6;
          ha += bVal * 0.42;
          s2 += bVal * 0.95;
          o3 += bVal * 0.16 * smoothstep01(0.55, 0.98, uOval);
        }
      }
    }
  }

  if (!shellOnly) {
    for (let k = 0; k < tube.shocks.length; k++) {
      const sh = tube.shocks[k]!;
      const width = Math.max(sh.innerRadiusShare, 1e-6);
      const wingLen = Math.max(sh.coneSlope, width * 0.5);
      const behind = sh.arcLength - arcS;
      if (behind < -0.5 * width || behind > 5.5 * wingLen) continue;
      const u = (offA - sh.lateralOffset[0]) / width;
      const v = (offB - sh.lateralOffset[1]) / width;
      const q = Math.hypot(u, v);
      if (q > 3.4) continue;
      gradNoise3x3Into(1.5 * u + 7 * k, 1.5 * v, (1.2 * behind) / width, tube.seed + 3 * k, SHOCK_M);
      gradNoise3x3Into(4.2 * u + k, 4.2 * v, (3.6 * behind) / width, tube.seed + 3 * k + 1, SHOCK_R2);
      const qq = Math.max(q * (1 + 0.34 * SHOCK_M[0]! + 0.13 * SHOCK_R2[0]!) + 0.05 * SHOCK_M[4]!, 0);
      const d = (behind - wingLen * (Math.sqrt(1 + 1.9 * qq * qq) - 1) * (0.55 + (0.5 * sh.strength) / (1 + sh.strength))) / width
        - 0.34 * SHOCK_M[8]! - 0.16 * SHOCK_R2[4]!;
      if (d < -0.35) continue;
      const obliquity = 1 / (1 + (1.9 * qq) ** 2);
      const clump = Math.exp(2.4 * SHOCK_R2[8]! + 2.0 * SHOCK_M[4]! - 0.4);
      const energy = sh.strength * clump;
      const rise = 1 / (1 + Math.exp(-(d - 0.02) / 0.022));
      const dPos = d > 0 ? d : 0;
      const skin = Math.exp(-dPos / Math.max(sh.coolingSkinShare, 0.02)) * rise;
      const layerDepth = Math.max(sh.coolingLayerShare, 0.08);
      const layer = Math.exp(-dPos / layerDepth) * rise * (1 - 0.8 * Math.exp(-dPos / (0.35 * layerDepth)));
      ha += energy * skin * Math.pow(obliquity, 0.75);
      s2 += energy * layer * Math.pow(obliquity, 0.45) * 0.62 * Math.exp(-((qq / 1.9) ** 2));
      o3 += energy * skin * obliquity * obliquity * (sh.strength > 1.3 ? 1.85 : 0.30);
      h2 += energy * skin * Math.pow(obliquity, 0.12) * (1 - 0.75 * obliquity) * 1.15;
    }
    if (qBeam < 2) {
      gradNoise3x3Into((1.6 * offA) / localRadius, (1.6 * offB) / localRadius, (arcS / localRadius) * 0.22, tube.seed + 200, SHOCK_M);
      const st2 = gradNoiseValue3((3.7 * offA) / localRadius + SHOCK_M[0]!, (3.7 * offB) / localRadius, (arcS / localRadius) * 0.5, tube.seed + 201);
      const beamE = 0.32 * Math.exp(-((qBeam * (1 + 0.4 * SHOCK_M[4]!)) ** 2) * 1.6) * Math.exp(2.0 * SHOCK_M[0]! + 1.3 * st2) * Math.exp(-arcS / 9000);
      s2 += beamE;
      ha += 0.35 * beamE;
      h2 += 0.28 * beamE;
    }
  }
  out[0] = Math.min(qBeam, qShell);
  out[1] = Math.max(localRadius, shellRadius * 0.25);
  out[2] = nodeIndex;
  out[3] = ha;
  out[4] = s2;
  out[5] = o3;
  out[6] = h2;
  out[7] = 0;
  out[8] = 0;
}

// source: jets-nuclei/handover.py line_light, integrates cross-section emissivity per segment for exact volume-to-line handover.
export function tubeLineLight(
  tube: FlowTube,
  viewToEye: Vec3,
  frequenciesGHz: readonly [number, number, number],
  options: { readonly radialSamples?: number; readonly angularSamples?: number; readonly subSegments?: number; readonly timeUnit?: number } = {},
): readonly (readonly [number, number, number])[] {
  const nr = options.radialSamples ?? 8;
  const nf = options.angularSamples ?? 12;
  const sub = options.subSegments ?? 2;
  const timeUnit = options.timeUnit ?? 0;
  const nodes = tube.nodes;
  const buf = new Float64Array(9);
  const result: [number, number, number][] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i]!, b = nodes[i + 1]!;
    const ds = b.arcLength - a.arcLength;
    let c0 = 0, c1 = 0, c2 = 0;
    for (let m = 0; m < sub; m++) {
      const f = (m + 0.5) / sub;
      const g = 1 - f;
      const posX = g * a.position[0] + f * b.position[0];
      const posY = g * a.position[1] + f * b.position[1];
      const posZ = g * a.position[2] + f * b.position[2];
      const tVec = unit([
        g * a.tangent[0] + f * b.tangent[0],
        g * a.tangent[1] + f * b.tangent[1],
        g * a.tangent[2] + f * b.tangent[2],
      ]);
      const nVec = a.normal;
      const bVec = cross(tVec, nVec);
      const rLoc = g * a.radius + f * b.radius;
      const rMax = 1.4 * rLoc;
      const dr = rMax / nr;
      const dPhi = (2 * Math.PI) / nf;
      for (let j = 0; j < nr; j++) {
        const r = (j + 0.5) * dr;
        const areaWeight = r * dr * dPhi * (ds / sub);
        for (let k = 0; k < nf; k++) {
          const phi = (k + 0.5 * (j & 1)) * dPhi;
          const cp = Math.cos(phi), sp = Math.sin(phi);
          sampleFlowTubeInto(
            tube,
            posX + r * (cp * nVec[0] + sp * bVec[0]),
            posY + r * (cp * nVec[1] + sp * bVec[1]),
            posZ + r * (cp * nVec[2] + sp * bVec[2]),
            viewToEye[0], viewToEye[1], viewToEye[2],
            timeUnit,
            frequenciesGHz,
            1, 0, 0,
            0, 1, 0,
            i,
            buf,
          );
          c0 += buf[3]! * areaWeight;
          c1 += buf[4]! * areaWeight;
          c2 += buf[5]! * areaWeight;
        }
      }
    }
    result.push([c0, c1, c2]);
  }
  return result;
}

// source: jets-nuclei.md section 7 & live-jets.md section 2, continuous volume-to-line-to-point handover weights summing to 1.
export function tubeHandoverWeights(pixelPerRadius: number, totalLengthPx: number): {
  readonly volume: number;
  readonly line: number;
  readonly point: number;
} {
  const volume = 1 - smoothstep01(0.5, 1.0, pixelPerRadius);
  const unresolvedLine = 1 - smoothstep01(1.0, 2.5, totalLengthPx);
  const line = Math.max(0, (1 - volume) * (1 - unresolvedLine));
  const point = Math.max(0, 1 - volume - line);
  return { volume, line, point };
}

// source: live-jets.md section 2, stored-flow handover below 40 px to points and above 60 px to volume.
export function storedFlowHandoverWeights(lengthPx: number): { readonly volume: number; readonly point: number } {
  const volume = smoothstep01(40, 60, lengthPx);
  return { volume, point: 1 - volume };
}
