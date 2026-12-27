import { VolumeKind } from '../../src/makers/galaxy/types';
import { discDustRatio } from '../../src/makers/galaxy/physics/gas/field';
import {
  cameraScalePx,
  cameraRotationMatrix,
  cameraFocalPx,
  type CameraState,
} from '../../src/core/camera/state';
import { f16BitsToF32, type GeneratedSplatBuffers } from '../../src/makers/galaxy/presets/procedural/index';
import { quatToMat3 } from '../../src/makers/galaxy/scene/deformation';
import { SCENE_RD as rd } from '../../src/core/math/dynamics-units';
import { columnArea } from '../../src/makers/galaxy/subsystems/fractal-dust';
import {
  evalSpiralKinematics,
  evalSpiralResponse,
  type GalaxyStructureContext,
} from '../../src/makers/galaxy/subsystems/galaxy-field';
import {
  metaArchetype,
  metaComponent,
  SplatArchetype,
  SplatComponent,
  Word,
  RADIATIVE_SPLAT_3D_FLOATS,
} from '../../src/makers/galaxy/types';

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
    tauV0RT: Math.exp(sum(fit.map(Math.log)) / fit.length - 8 * slope),
    scaleOverRd: slope < 0 ? -0.25 / slope : null,
    monotoneBeyondRd: profile.slice(5).every((v, i) => v <= profile[i + 4]!),
  };
}

function face(
  tau: Float32Array,
  w: number,
  scale: number,
  ctx: GalaxyStructureContext,
  rot: ArrayLike<number>,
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

// Independent projection of the packed catalogue using the registered
// edge camera. Keep the original axial grid for the historical gate.
export function matchedEdge(scene: GeneratedSplatBuffers, cam: CameraState, hd: number) {
  if (cam.width !== cam.height || cam.mode !== 'orbit') throw Error('Expected a square orbit view');
  const f = scene.splats, words = new Uint32Array(f.buffer, f.byteOffset, f.length);
  const n = cam.width, scale = cameraScalePx(cam), view = cameraRotationMatrix(cam);
  const map = new Float32Array(n * n), rot = new Float64Array(9);
  for (let o = 0; o < f.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
    if (metaArchetype(words[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
    const q = o + Word.quat, k = o + Word.scale;
    quatToMat3(f[q]!, f[q+1]!, f[q+2]!, f[q+3]!, rot);
    const axis = (i: number, j: number) => view[i]! * rot[j]! + view[i+1]! * rot[j+3]! + view[i+2]! * rot[j+6]!;
    const position = (i: number) => view[i]! * (f[o]! - cam.panGal[0]) + view[i+1]! * (f[o+1]! - cam.panGal[1]) +
      view[i+2]! * (f[o+2]! - cam.panGal[2]);
    // Project the covariance through the local S0 perspective Jacobian.
    // The chord integrates along the unit ray, so convert projected area
    // into perpendicular area with the viewing cosine as well.
    const x = position(0), y = position(3);
    const depth = cam.orbitDistance ? cam.orbitDistance - position(6) : Infinity;
    if (depth <= 0) continue;
    const mag = cam.orbitDistance ? cam.orbitDistance / depth : 1;
    const dx = x / depth, dy = y / depth;
    const project = (i: number, a: number) => mag * (axis(i,a) + (i === 0 ? dx : dy) * axis(6,a));
    const cov = (i: number, j: number) => [0,1,2].reduce((s, a) => s + project(i,a) * project(j,a) * f[k+a]! ** 2, 0);
    const mass = 2 * Math.PI * columnArea(f[k]!, f[k+1]!, f[k+2]!) * f16BitsToF32(words[o + Word.spec23]! & 65535);
    deposit(map, n, scale, x * mag, y * mag, cov(0,0), cov(0,3), cov(3,3),
      mass * mag * mag * Math.hypot(1, dx, dy));
  }
  return edge(map, n, scale, hd);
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
        arch === VolumeKind.STELLAR &&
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
    const longitude = bins(10), samples = bins(10);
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
      const lon = Math.atan2((i % w) + .5 - w / 2, focal) * 180 / Math.PI;
      const lat = Math.atan2(Math.abs(Math.floor(i / w) + .5 - h / 2),
        Math.hypot(focal, (i % w) + .5 - w / 2)) * 180 / Math.PI;
      if (lat >= 3.5 && lat <= 4.5 && Math.abs(lon) < 10) {
        const j = Math.floor((lon + 10) / 2);
        longitude[j]! += 2.5 * Math.LOG10E * tau[i]!;
        samples[j]!++;
      }
      if (b < profile.length) {
        profile[b]! += tau[i]!;
        counts[b]!++;
      }
      if (b < 2) lane.push(tau[i]!);
    }
    const av = profile.map((t, i) => (2.5 * Math.LOG10E * t) / counts[i]!);
    const crossing = av.findIndex((t) => t < av[0]! / Math.E);
    const byLongitude = longitude.map((v, i) => v / samples[i]!);
    const avWindow = { byLongitude, median: percentile(byLongitude, .5), p25: percentile(byLongitude, .25) };
    return { avWindow, avByDegree: av, efoldDeg: crossing < 0 ? null : crossing, lane: distribution(lane) };
  }
  if (cam.inclDeg < 45) return face(tau, w, scale, ctx, cameraRotationMatrix(cam));
  return { scale, ...edge(tau, w, scale, hd) };
}

import { params, provenance } from '../../src/makers/galaxy/physics/data/params';
import { dispersionHI, verticalAt } from '../../src/makers/galaxy/physics/gas/flow/vertical';
import { fitRmol, line } from '../../src/makers/galaxy/physics/gas/pressure';

import { mat3ToQuat } from '../../src/core/camera/state';

function percentile(values: number[], p: number) {
  if (!values.length) return null;
  const a = [...values].sort((x, y) => x - y);
  const u = p * (a.length - 1), i = Math.floor(u);
  return a[i]! + (u - i) * (a[Math.ceil(u)]! - a[i]!);
}

// The registered S5 uses the spiral preset. Preserve its solar azimuth
// while moving to the physical observer and aiming at the centre.
export function solarCamera(scale: number) {
  const az = Math.atan2(-.36, 1.88), x = Math.cos(az), y = Math.sin(az);
  const elevation = Math.atan2(params.sunZ, params.sunR), c = Math.cos(elevation), s = Math.sin(elevation);
  const flyPos: [number, number, number] = [x * params.sunR / scale, y * params.sunR / scale, params.sunZ / scale];
  return { flyPos, flyQuat: mat3ToQuat(new Float32Array([-y, x, 0, -x*s, -y*s, c, x*c, y*c, s])) };
}

function cdf(x: number) {
  const t = 1 / (1 + .2316419 * Math.abs(x));
  const tail = Math.exp(-x*x/2) / Math.sqrt(2*Math.PI) * t *
    (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x < 0 ? tail : 1 - tail;
}

// Finite Gaussian chords from the packed catalogue, independent of GPU
// filtering. The polar benchmark is a half-column from the midplane.
export function sightlines(scene: GeneratedSplatBuffers, cam: CameraState) {
  const [x, y, z] = cam.flyPos!, radius = Math.hypot(x, y);
  const f = scene.splats, u = new Uint32Array(f.buffer, f.byteOffset, f.length);
  const rot = new Float64Array(9);
  const scale = scene.structureCtx.units.kpcPerUnit;
  function trace(l: number, b: number) {
    const polar = Math.abs(b) === 90;
    // The camera’s right vector points along increasing solar azimuth,
    // clockwise from the inward ray. Match the GPU’s left-to-right bins.
    const theta = Math.atan2(-y, -x) - l * Math.PI / 180;
    const angle = b * Math.PI / 180 - (polar ? 0 : Math.atan2(z, radius));
    const dx = Math.cos(theta) * Math.cos(angle), dy = Math.sin(theta) * Math.cos(angle), dz = Math.sin(angle);
    const far = polar ? Infinity : radius / Math.cos(angle);
    let av = 0, local = 0;
    for (let o = 0; o < f.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
      if (metaArchetype(u[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
      const q = o + Word.quat;
      quatToMat3(f[q]!, f[q+1]!, f[q+2]!, f[q+3]!, rot);
      let oo = 0, dd = 0, od = 0, min = Infinity;
      for (let j = 0; j < 3; ++j) {
        const s = f[o + Word.scale + j]!;
        min = Math.min(s, min);
        const a = ((x - f[o]!) * rot[j]! + (y - f[o+1]!) * rot[j+3]! +
          ((polar ? 0 : z) - f[o+2]!) * rot[j+6]!) / s;
        const d = (dx * rot[j]! + dy * rot[j+3]! + dz * rot[j+6]!) / s;
        oo += a*a;
        dd += d*d;
        od += a*d;
      }
      const sigma = 1 / Math.sqrt(dd);
      const amp = 2.5 * Math.LOG10E * f16BitsToF32(u[o + Word.spec23]! & 65535) *
        sigma / min * Math.exp(-.5 * (oo - od*od/dd));
      const near = cdf((polar ? 0 : cam.nearClip ?? 0) / sigma + od*sigma);
      av += amp * (cdf(far / sigma + od*sigma) - near);
      local += amp * (cdf(.5 / scale / sigma + od*sigma) - near);
    }
    return { av, local };
  }
  const rays = Array.from({ length: 10 }, (_, i) => [trace(2*i-9, 4), trace(2*i-9, -4)]);
  const byLongitude = rays.map(pair => sum(pair.map(r => r.av)) / 2);
  return { byLongitude, median: percentile(byLongitude, .5), centre: trace(0, 0).av,
    pole: trace(0, 90).av, nearbyShare: ratio(sum(rays.flat().map(r => r.local)), 2 * sum(byLongitude)) };
}

function cloudFit(masses: number[]) {
  // Fit dN/dM in equal log bins. Report unresolved slopes as null.
  if (!masses.length) return { points: [], gamma: null };
  const min = Math.min(...masses), max = Math.max(...masses);
  const step = Math.log(max / min) / 10;
  const counts = bins(10);
  for (const mass of masses) counts[Math.min(9, Math.floor(Math.log(mass / min) / step))]!++;
  const points = counts.flatMap((n, i) => {
    const lo = min * Math.exp(i * step);
    return n && step ? [[Math.log10(lo * Math.exp(step / 2)), Math.log10(n / (lo * Math.expm1(step)))]] : [];
  });
  return { points, gamma: points.length > 2 ? line(points).slope : null };
}

export function gasMetrics(scene: GeneratedSplatBuffers, cat = catalogueMetrics(scene)) {
  const ctx = scene.structureCtx, field = ctx.gas;
  if (!field?.catalogue) return null;
  const { tables: t, catalogue: c, model: m } = field, g = t.profiles;
  const { mHI, mH2 } = g.masses;
  const at = (r: number) => verticalAt(t.vertical, r);
  const kk = (r: number) => params.mwHeight * 1000 * Math.exp((r - params.mwRadius) / params.mwScale);
  const profile = Array.from({ length: 101 }, (_, i) => {
    const r = g.r25 * i / 50, v = at(r);
    return { r, hi: g.sigmaHI(r), h2: g.sigmaH2(r), dg: discDustRatio(g, r, ctx.params.dust),
      hiPc: v.HI.hwhm, h2Pc: v.H2.hwhm, kk: kk(r) };
  });
  const totalFit = line(profile.slice(10).map(a => [a.r / g.r25, Math.log(a.hi + a.h2)]));
  const h2Fit = line(profile.slice(10, 51).map(a => [a.r / m.rd, Math.log(a.h2)]));
  const transition = g.lH2 * Math.log(g.sigmaH2(0) / g.hi0);
  const rWang = g.atomic ? g.rHI : g.rb + g.hOut * Math.log(g.hi0 / params.helium);
  const arm = c.clouds.filter(a => a.e >= .9), ia = c.clouds.filter(a => a.e <= .1);
  const mfArm = cloudFit(arm.map(a => a.mass)), mfIa = cloudFit(ia.map(a => a.mass));
  const speed = sum([5, 6, 7].map(x => m.circularSpeed(x * m.rd))) / 3;
  const groups: number[][] = [[], []];
  for (const a of t.rings) if (a.r >= m.rd && a.r < 2 * m.rd) {
    const r = a.r / t.kpcPerUnit;
    const phase = evalSpiralKinematics(ctx, r).dustPhaseRad;
    a.H2.forEach((w, j) => {
      const phi = 2 * Math.PI * (j + .5) / a.H2.length;
      groups[Number(evalSpiralResponse(ctx, r, phi, phase).ridge >= .5)]!.push(w * g.sigmaH2(a.r));
    });
  }
  const f = scene.splats, u = new Uint32Array(f.buffer, f.byteOffset, f.length);
  let ir = 0;
  for (let o = 0; o < f.length; o += RADIATIVE_SPLAT_3D_FLOATS) {
    if (metaArchetype(u[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
    const amp = f[o + Word.log_amp]!;
    ir += amp > 20 ? amp : Math.log1p(Math.exp(amp));
  }
  const vertical = at(.5 * g.r25);
  // The RT-comparable central tau is that of the diffuse dust alone
  // (Popescu+2011): fit the same quarter-Rd annuli as the face-on map.
  const diffuse = radialSummary(Array.from({ length: 16 }, (_, i) => {
    let s = 0;
    for (let j = 0; j < 64; j++) s += field.diffuseTauFaceOn((i + .5) * m.rd / 4, (j + .5) * Math.PI / 32);
    return s / 64;
  }));
  const keys = Object.keys(params) as (keyof typeof params)[];
  return {
    mHI, mH2, mDust: c.mDust, mDustDraine: c.mDust * params.dgDraine / params.dgSolar,
    btfrResidualDex: Math.log10(g.masses.stars + mHI + mH2) - 3.85 * Math.log10(speed) - 1.99,
    rd: m.rd, r25: g.r25, sigmaHIMax: g.hi0, hiProfileClamped: g.hiProfileClamped,
    rHIOverR25: rWang / g.r25, wangResidualDex: Math.log10(rWang / g.rWang),
    lH2OverRd: -1 / h2Fit.slope, gasEfoldOverR25: -1 / totalFit.slope, rmolFit: fitRmol(m, g),
    sigmaGasAtRmol1: !g.atomic && transition >= 0 && transition <= g.rb ? 2 * g.hi0 : null,
    hwhmH2Pc: vertical.H2.hwhm, hwhmHIPc: vertical.HI.hwhm,
    hiFlare: at(2*g.r25).HI.hwhm / at(.2*g.r25).HI.hwhm,
    mwFlareResidual: Math.max(...Array.from({ length: 151 }, (_, i) => {
      const r = 10 + i / 10;
      return Math.abs(at(r).HI.hwhm / kk(r) - 1);
    })),
    sigmaHIAtR25: dispersionHI(1), tauV0RT: diffuse.tauV0RT, tauV0Total: cat.face.tauV0RT, tauCentreAnnulus: cat.face.centralTau,
    dustScaleOverRd: cat.face.scaleOverRd, extraplanarFraction: t.ep, extraplanarHkpc: t.epHeight,
    cloudSlope: { arm: mfArm.gamma, interarm: mfIa.gamma }, cloudM0: { arm: Math.max(...arm.map(a => a.upper)) },
    sigmaCloudMedian: percentile(c.clouds.map(a => a.sigma), .5), clamps: c.clamps,
    h2Contrast: ratio(distribution(groups[1]!).mean, distribution(groups[0]!).mean),
    closure: { dust: Math.abs(c.mDust / t.dustMass - 1), HI: Math.abs(c.mHI / mHI - 1), H2: Math.abs(c.mH2 / mH2 - 1) },
    irClosure: ir / scene.absorbedBol1e6Lsun, absorbed: scene.absorbedBol1e6Lsun,
    profile, mfArm, mfIa, provenance: keys.filter(k => provenance(k).gate === 'soft'),
  };
}
