import {
  cameraScalePx,
  cameraRotationMatrix,
  cameraFocalPx,
  type CameraState,
} from '../rosse-core/camera';
import { f16BitsToF32, type GeneratedSplatBuffers } from './procedural';
import { quatToMat3 } from './scene/deformation';
import { DISC_SCALE_U as rd } from './scene/units';
import { columnArea } from './subsystems/fractal-dust';
import {
  evalSpiralKinematics,
  evalSpiralResponse,
  type GalaxyStructureContext,
} from './subsystems/galaxy-field';
import {
  metaArchetype,
  metaComponent,
  SplatArchetype,
  SplatComponent,
  Word,
  RADIATIVE_SPLAT_3D_FLOATS,
} from './types';

function sum(a: number[]) {
  return a.reduce((x, y) => x + y, 0);
}
function bins(n: number) {
  return Array<number>(n).fill(0);
}
function ratio(a: number, b: number) {
  return b > 0 ? a / b : null;
}

export function distribution(a: number[]) {
  const sorted = a.slice().sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  const median = a.length ? (sorted[mid]! + sorted[a.length - 1 - mid]!) / 2 : 0;
  const logs = a.filter((x) => x > 0).map(Math.log);
  const centre = sum(logs) / logs.length;
  const mean = sum(a) / a.length;
  return {
    pixels: a.length,
    mean,
    medianOverMean: ratio(median, mean),
    positive: logs.length,
    sigmaLn: logs.length ? Math.sqrt(sum(logs.map((x) => (x - centre) ** 2)) / logs.length) : null,
  };
}

// Eight neighbours keep diagonal filaments together. Count the area in
// multi-pixel components separately from the largest coherent structure.
export function components(mask: Uint8Array, w: number) {
  const work = mask.slice();
  let covered = 0,
    isolated = 0,
    largest = 0;
  for (let i = 0; i < work.length; i++) {
    if (!work[i]) continue;
    const stack = [i];
    work[i] = 0;
    let size = 0;
    while (stack.length) {
      const k = stack.pop()!;
      size++;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = (k % w) + dx,
            j = k + dy * w + dx;
          if (x >= 0 && x < w && work[j]) {
            work[j] = 0;
            stack.push(j);
          }
        }
    }
    covered += size;
    if (size === 1) isolated++;
    largest = Math.max(largest, size);
  }
  return {
    covered,
    connectedShare: ratio(covered - isolated, covered),
    largestShare: ratio(largest, covered),
  };
}

// Fit log column in equal-width annuli from 1 to 3 canonical scale lengths.
export function radialSummary(profile: number[]) {
  const fit = profile.slice(4, 12);
  const slope = sum(fit.map((t, i) => (i - 3.5) * Math.log(t))) / 42;
  return {
    tauByQuarterRd: profile,
    centralTau: profile[1],
    scaleOverRd: slope < 0 ? -0.25 / slope : null,
    monotoneBeyondRd: profile.slice(5).every((v, i) => v <= profile[i + 4]!),
  };
}

function face(
  tau: Float32Array,
  w: number,
  scale: number,
  ctx: GalaxyStructureContext,
  rot: Float32Array,
) {
  // The golden "face-on" orbit is inclined by 22 degrees. Invert the
  // projected disc basis and remove the thin-screen path length factor.
  const det = rot[0]! * rot[4]! - rot[1]! * rot[3]!;
  const totals = bins(16),
    counts = bins(16);
  const arms: number[] = [],
    gaps: number[] = [];
  const h = tau.length / w;
  for (let i = 0; i < tau.length; i++) {
    const x = ((i % w) + 0.5 - w / 2) / scale,
      y = (Math.floor(i / w) + 0.5 - h / 2) / scale;
    const gx = (rot[4]! * x - rot[1]! * y) / det;
    const gy = (rot[0]! * y - rot[3]! * x) / det;
    const t = tau[i]! * Math.abs(det);
    const r = Math.hypot(gx, gy),
      bin = Math.floor((4 * r) / rd);
    if (bin >= totals.length) continue;
    totals[bin]! += t;
    counts[bin]!++;
    if (r >= rd && r < 2 * rd) {
      // Use the predicted shock, so a bright pixel cannot select its own mask.
      const phi = Math.atan2(gy, gx);
      const phase = evalSpiralKinematics(ctx, r).dustPhaseRad;
      const ridge = evalSpiralResponse(ctx, r, phi, phase).ridge;
      (ridge >= 0.5 ? arms : gaps).push(t);
    }
  }
  const arm = distribution(arms),
    interarm = distribution(gaps);
  return {
    ...radialSummary(
      totals
        .map((t, i) => t / counts[i]!)
        .slice(0, Math.min(16, Math.ceil((2 * Math.min(w, h)) / (scale * rd)))),
    ),
    pixelsByQuarterRd: counts,
    arm,
    interarm,
    contrast: ratio(arm.mean, interarm.mean),
  };
}

export function edge(tau: Float32Array, w: number, scale: number, hd: number) {
  const h = tau.length / w,
    mask = new Uint8Array(tau.length);
  const lane: number[] = [],
    rows = bins(h);
  let high = 0,
    highTau = 0;
  for (let i = 0; i < tau.length; i++) {
    const y = Math.floor(i / w),
      z = Math.abs(y + 0.5 - h / 2) / scale;
    if (Math.abs((i % w) + 0.5 - w / 2) > 2.5 * rd * scale || z > rd) continue;
    const t = tau[i]!;
    rows[y]! += t;
    if (z <= hd) lane.push(t);
    if (z > 3 * hd) {
      high++;
      highTau += t;
      if (t > 0.1) mask[i] = 1;
    }
  }
  const groups = components(mask, w);
  return {
    hd,
    lane: distribution(lane),
    highFraction: ratio(highTau, sum(rows)),
    rows,
    ...groups,
    highPixels: high,
    coverage: ratio(groups.covered, high),
  };
}

// Integrate out the line of sight analytically. The remaining 2D marginal
// includes the off-diagonal covariance of a tilted, elongated cloud.
function deposit(
  map: Float32Array,
  n: number,
  s: number,
  x: number,
  y: number,
  xx: number,
  xy: number,
  yy: number,
  mass: number,
) {
  const det = xx * yy - xy * xy,
    peak = mass / (2 * Math.PI * Math.sqrt(det));
  const lo = (v: number, d: number) => Math.max(0, Math.floor(n / 2 + s * (v - 5 * Math.sqrt(d))));
  const hi = (v: number, d: number) => Math.min(n, Math.ceil(n / 2 + s * (v + 5 * Math.sqrt(d))));
  const endX = hi(x, xx),
    endY = hi(y, yy),
    startX = lo(x, xx);
  for (let j = lo(y, yy); j < endY; j++) {
    const b = (j + 0.5 - n / 2) / s - y;
    for (let i = startX; i < endX; i++) {
      const a = (i + 0.5 - n / 2) / s - x;
      const q = (yy * a * a - 2 * xy * a * b + xx * b * b) / det;
      if (q < 25) map[j * n + i]! += peak * Math.exp(-q / 2);
    }
  }
}

export function catalogueMetrics(scene: GeneratedSplatBuffers) {
  const { splats: f, structureCtx: ctx } = scene;
  const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
  const n = 512,
    scale = n / (8 * rd),
    faceMap = new Float32Array(n * n),
    edgeMap = new Float32Array(n * n);
  const rot = new Float64Array(9);
  let packed = 0,
    light = 0,
    starMoment = 0;
  for (let o = 0; o < f.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
    const meta = u[o + Word.meta]!,
      arch = metaArchetype(meta);
    const dust = arch === SplatArchetype.FRACTAL_DUST;
    // The legacy spiral generator assigns every fifth disc ID to the thick disc.
    if (
      !dust &&
      !(
        arch === SplatArchetype.DIFFUSE_STELLAR &&
        metaComponent(meta) === SplatComponent.DISC &&
        u[o + Word.seed_id]! % 5 !== 0
      )
    )
      continue;
    const x = f[o]!,
      y = f[o + 1]!,
      z = f[o + 2]!,
      k = o + Word.scale,
      q = o + Word.quat;
    const a = f[k]!,
      b = f[k + 1]!,
      c = f[k + 2]!;
    quatToMat3(f[q]!, f[q + 1]!, f[q + 2]!, f[q + 3]!, rot);
    const cov = (i: number, j: number) =>
      rot[i]! * rot[j]! * a * a +
      rot[i + 1]! * rot[j + 1]! * b * b +
      rot[i + 2]! * rot[j + 2]! * c * c;
    if (dust) {
      const mass = 2 * Math.PI * columnArea(a, b, c) * f16BitsToF32(u[o + Word.spec23]! & 65535);
      packed += mass;
      deposit(faceMap, n, scale, x, y, cov(0, 0), cov(0, 3), cov(3, 3), mass);
      deposit(edgeMap, n, scale, x, z, cov(0, 0), cov(0, 6), cov(6, 6), mass);
    } else if (Math.abs(x) <= 2.5 * rd) {
      const amp = f[o + Word.log_amp]!,
        lum = amp > 20 ? amp : Math.log1p(Math.exp(amp));
      // E|Z| for a displaced Gaussian, evaluated by normal quadrature.
      const sigma = Math.sqrt(cov(6, 6));
      let moment = 0;
      for (let j = -24; j <= 24; j++)
        moment += Math.abs(z + (sigma * j) / 4) * Math.exp((-j * j) / 32);
      light += lum;
      starMoment += (lum * moment) / (4 * Math.sqrt(2 * Math.PI));
    }
  }
  const rows = bins(n);
  for (let i = 0; i < edgeMap.length; i++)
    if (Math.abs((i % n) + 0.5 - n / 2) <= scale * 2.5 * rd)
      rows[Math.floor(i / n)]! += edgeMap[i]!;
  // For a two-sided exponential the maximum likelihood scale is mean |z|.
  const hd = sum(rows.map((t, i) => t * Math.abs(i + 0.5 - n / 2))) / scale / sum(rows);
  const hs = starMoment / light;
  const budget = scene.dustColumnBudget;
  return {
    ...ctx.units,
    scale,
    hd,
    hs,
    hdOverHs: hd / hs,
    rdOverHs: rd / hs,
    budget,
    packed,
    closureError: ratio(Math.abs(packed - budget), budget),
    face: face(faceMap, n, scale, ctx, new Float32Array([1, 0, 0, 0, 1])),
    edge: edge(edgeMap, n, scale, hd),
  };
}

export function renderMetrics(
  tau: Float32Array,
  cam: CameraState,
  ctx: GalaxyStructureContext,
  hd: number,
) {
  const { width: w, height: h } = cam;
  if (tau.length !== w * h || tau.some((t) => !Number.isFinite(t) || t < 0))
    throw Error('Invalid τ_V plane');
  const scale = cameraScalePx(cam);
  if (cam.mode === 'fly') {
    const focal = cameraFocalPx(cam);
    const profile = bins(30),
      counts = bins(30),
      lane: number[] = [];
    for (let i = 0; i < tau.length; i++) {
      const b = Math.floor(
        (Math.atan2(
          Math.abs(Math.floor(i / w) + 0.5 - h / 2),
          Math.hypot(focal, (i % w) + 0.5 - w / 2),
        ) *
          180) /
          Math.PI,
      );
      if (b < profile.length) {
        profile[b]! += tau[i]!;
        counts[b]!++;
      }
      if (b < 2) lane.push(tau[i]!);
    }
    const av = profile.map((t, i) => (2.5 * Math.LOG10E * t) / counts[i]!);
    const crossing = av.findIndex((t) => t < av[0]! / Math.E);
    return { avByDegree: av, efoldDeg: crossing < 0 ? null : crossing, lane: distribution(lane) };
  }
  if (cam.inclDeg < 45) return face(tau, w, scale, ctx, cameraRotationMatrix(cam));
  return { scale, ...edge(tau, w, scale, hd) };
}
