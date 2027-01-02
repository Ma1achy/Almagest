import * as det from '../../../../../../../core/math/det';
import { BoundedMap } from '../../../../../../../core/memory/cache';
import { measuredShare } from '../../../gas/flow/profile.twin';
import { isAccepted } from '../../../../generator';
import { cloudsGoBack } from '../../../../generator';
import { DIG_HEIGHT_KPC as catalogueHeightKpc } from '../../../../generator/params';
import { ringWeights as catalogueWeights } from '../../../../generator/gas/field';
import { namedClouds as catalogueClouds } from '../../../../generator/gas/named-clouds';
import { evalSpiralKinematics, spiralArmAngleAtR } from '../../../../subsystems/galaxy-field';
import { params as p } from '../../../data/params';
import { armPatterns, type AnalyticDiscGas } from '../../../gas/field';
import { localBubble } from '../../../gas/structure/layers';
import { radialPair } from '../../../gas/structure/columns';
import { ringWeights } from '../../../gas/structure/rings';
import { HOLE_TWIST, STRUCTURE_TWIST } from '../../../gas/flow/disc-structure';
import { KAPPA_D } from '../../../gas/light/metallicity';
import { GAS_TABLE, GasParams } from '../rows';
import { GAS_MAP_R, GAS_MAP_PHI, HALPHA_PER_SFR, HALPHA_UNIT, DIG_FRACTION, DIG_GRID, logVariance, TAU_PER_H, packClouds } from './map-parts';
export { GAS_MAP_R, GAS_MAP_PHI, CLOUD_ROWS, HALPHA_PER_SFR, HALPHA_UNIT, DIG_FRACTION, DIG_GRID, TAU_PER_H, packClouds } from './map-parts';
import { MSUN, M_H, PC, TAU_V_PER_H } from '../../../../../../../core/physics/light/spectrum/domain';
import { leakedPhotons } from '../../../nebular/regions/leaks';
import { atomicColumn, molecularColumn } from '../../../gas/profiles';
import { cloudComponents, nearClouds, NEAR_WARM } from '../../../../subsystems/local-ism';
import { namedClouds } from '../../named-clouds';
import { dispersionHI, dispersionH2, verticalAt } from '../../../gas/flow/vertical';
import { type GalaxyStructureContext } from '../../../../subsystems/galaxy-field';
import { atOnce } from '../../../../slices';
import { evalYoungMidplaneZ } from '../../../../subsystems/disc/warp';

export { GAS_TABLE };
export const GAS_PARAM_VEC4 = GasParams.rows;
export const GAS_PHASES = ['H2', 'HIcold', 'HIwarm', 'lifted'] as const;

export interface GasMaps {
  params: Float32Array;
  map: Float32Array;
  aux: Float32Array;
  clouds: Float32Array;
  rMin: number;
  lnSpan: number;
}

// source: Padoan & Nordlund 2011; Federrath+2008
const SOUND = { H2: .19, HIcold: .8, HIwarm: 7.2 } as const;

// source: Isothermal turbulence rms b M, contrast from warm and cold Mach numbers at 0.6 R25.
export const CALM = 1 - dispersionHI(.6) / SOUND.HIwarm / (p.sigmaCold / SOUND.HIcold);
// source: fit to Edenhofer+2024 within 420 pc (disc/local.py)
export const CALM_LOSS = 1.4;

export const DIG_HEIGHT_KPC = p.digHeight;
// source: ESTIMATE, electron scale height
export const DIG_REACH_KPC = 1;
export const digKernel = (d2: number, z: number) => z / (2 * Math.PI * det.pow((d2 + z * z), 1.5));

const H_PER_SIGMA = MSUN / (PC * PC) / M_H;
export function hydrogenPerDust(gas: AnalyticDiscGas, rMin: number, lnSpan: number) {
  const t = gas.tables;
  return Float32Array.from({ length: GAS_TABLE }, (_, i) => {
    const { dg } = radialPair(t, rMin * t.kpcPerUnit * det.exp(lnSpan * (i + .5) / GAS_TABLE));
    return dg > 0 ? TAU_V_PER_H * H_PER_SIGMA / (p.helium * KAPPA_D * dg * (1 - t.ep)) : 0;
  });
}

const digTables = new BoundedMap<string, Float64Array>(4);
const digTable = (rMinKpc: number, lnSpan: number, m: number): Float64Array => digTables.getOrMake([rMinKpc, lnSpan, m].join(), () => {
  const r = Float64Array.from({ length: m }, (_, i) => rMinKpc * det.exp(lnSpan * (i + .5) / m)), table = new Float64Array(det.whole(m, 3));
  for (let a = 0, o = 0; a < m; a++) for (let b = 0; b < m; b++) for (let j = 0; j < m; j++, o++)
    table[o] = digKernel(det.whole(r[a]!, 2) + det.whole(r[b]!, 2) - 2 * r[a]! * r[b]! * det.cos(2 * Math.PI * j / m), DIG_REACH_KPC);
  return table;
});

function digNorms(rMinKpc: number, lnSpan: number, m: number) {
  const table = digTable(rMinKpc, lnSpan, m);
  const area = (i: number) => Math.PI * (rMinKpc * rMinKpc) * det.exp(2 * lnSpan * i / m) * det.expm1(2 * lnSpan / m) / m;
  return Array.from({ length: m }, (_, a) => {
    let sum = 0;
    for (let i = 0, o = a * m * m; i < m; i++) for (let j = 0; j < m; j++, o++) sum += area(i) * table[o]!;
    return 1 / sum;
  });
}

function leakGrid(ctx: GalaxyStructureContext, layer: number, rMinKpc: number, lnSpan: number, m: number, k: number, norm: readonly number[]) {
  const grid = new Float32Array(m * m), clusters = ctx.hii?.clusters ?? [], total = clusters.reduce((a, c) => a + leakedPhotons(c), 0);
  const share = layer > 0 ? Math.min(1, total / layer) : 0;
  if (share > 0) for (const c of clusters) {
    const x = det.log(Math.max(det.hypot(c.centre[0], c.centre[1]) * k, rMinKpc) / rMinKpc) / lnSpan * m - .5, i = Math.min(Math.max(Math.floor(x), 0), m - 2);
    const y = det.atan2(c.centre[1], c.centre[0]) / (2 * Math.PI) * m - .5, j = Math.floor(y), f = Math.min(Math.max(x - i, 0), 1), g = y - j;
    for (const [a, u] of [[i, 1 - f], [i + 1, f]] as const) for (const [b, v] of [[j, 1 - g], [j + 1, g]] as const)
      grid[a * m + ((b % m) + m) % m]! += share * k * k * leakedPhotons(c) / total * u * v * norm[a]!;
  }
  return { grid, share };
}

export function prepareGasMaps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext, nR: number, nPhi: number, named: boolean, catalogue = isAccepted(ctx.params)) {
  const t = gas.tables, g = t.profiles, k = t.kpcPerUnit;
  const rMinKpc = .02, rMaxKpc = t.maxR;
  const lnSpan = det.log(rMaxKpc / rMinKpc);
  const rowArea = (i: number) => {
    const lo = rMinKpc * det.exp(lnSpan * i / nR) / k, hi = rMinKpc * det.exp(lnSpan * (i + 1) / nR) / k;
    return Math.PI * (hi * hi - lo * lo);
  };
  const shift = new Float64Array(GAS_TABLE);
  for (let row = 0; row < GAS_TABLE; row++) {
    const r = rMinKpc * det.exp(lnSpan * (row + .5) / GAS_TABLE);
    if (catalogue) {
      const sceneR = r / k;
      const angle = ctx.armsEff ? spiralArmAngleAtR(ctx, 0, sceneR, evalSpiralKinematics(ctx, sceneR).dustPhaseRad) : 0;
      shift[row] = row ? angle - 2 * Math.PI * Math.round((angle - shift[row - 1]!) / (2 * Math.PI)) : angle;
    } else shift[row] = ctx.winding * (STRUCTURE_TWIST + HOLE_TWIST) / 2 * det.log(r);
  }
  const shiftAt = (u: number) => {
    const x = Math.min(Math.max(u * GAS_TABLE - .5, 0), GAS_TABLE - 1);
    const i = Math.min(Math.floor(x), GAS_TABLE - 2);
    return Math.fround(shift[i]! + (x - i) * (shift[i + 1]! - shift[i]!));
  };
  const clouds = named ? (catalogue ? catalogueClouds : namedClouds)(gas, ctx) : [];
  const regions = catalogue ? new Float64Array(nR) : undefined;
  const rowMass = new Float64Array(nR), taken = new Float64Array(nR);
  let sfrTotal = 0;
  const rows = Array.from({ length: nR }, (_, i) => {
    const r = rMinKpc * det.exp(lnSpan * (i + .5) / nR);
    const offset = shiftAt((i + .5) / nR);
    const pair = radialPair(t, r);
    const hi = atomicColumn(g, r);
    const h2 = molecularColumn(g, r) / g.masses.mH2;
    const lift = (1 - pair.f) * pair.a.lift + pair.f * pair.b.lift;
    const kd = KAPPA_D * pair.dg, ep = t.ep;
    const area = rowArea(i);
    const molecular = kd * (1 - ep) * h2 * t.mH2;
    const sfr = h2 * t.mH2 * 1e6 / t.depletion * k * k;
    rowMass[i] = area * (1 - p.diffuseH2) * molecular;
    sfrTotal += area * sfr;
    return { r, offset, atomic: kd * (1 - ep) * hi, diffuse: p.diffuseH2 * molecular,
      clumped: (1 - p.diffuseH2) * molecular, lifted: pair.dg ? KAPPA_D * h2 * lift * ep * t.dustMass : 0,
      young: sfr, digNorm: 0 };
  });
  for (const c of clouds) {
    const width = Math.max(.3, 3 * c.sigma[0] * k);
    const w = Array.from(rowMass, (m, i) => m * det.exp(-.5 * det.whole(((rows[i]!.r - c.rKpc) / width), 2)));
    const sum = w.reduce((a, b) => a + b, 0);
    if (sum > 0) for (let i = 0; i < nR; i++) taken[i]! += c.mass * w[i]! / sum;
  }
  // source: ESTIMATE, complex gathers gas over ~1 kpc
  for (const c of named ? ctx.hii?.clusters ?? [] : []) if (c.cloudGas) {
    const at = det.hypot(c.cloudAt[0], c.cloudAt[1]) * k;
    const w = Array.from(rowMass, (m, i) => m * det.exp(-.5 * det.whole(((rows[i]!.r - at) / .6), 2)));
    const sum = w.reduce((a, b) => a + b, 0), mass = c.cloudGas * TAU_PER_H * det.pow10(c.logZ) / det.whole((1000 * k), 2);
    if (sum > 0) for (let i = 0; i < nR; i++) {
      const share = mass * w[i]! / sum;
      taken[i]! += share;
      if (regions) regions[i]! += share;
    }
  }
  let removed = 0, wanted = 0, lent = 0, left = 0;
  const norms = catalogue ? undefined : digNorms(rMinKpc, lnSpan, Math.min(DIG_GRID, nR, nPhi));
  const leaks = !norms ? { grid: new Float32Array(DIG_GRID * DIG_GRID), share: 0 }
    : leakGrid(ctx, gas.ionised?.diffuse ?? 0, rMinKpc, lnSpan, norms.length, k, norms);
  for (let i = 0; i < nR; i++) {
    const cut = Math.min(taken[i]!, rowMass[i]!);
    removed += cut;
    wanted += taken[i]!;
    rows[i]!.clumped *= rowMass[i]! > 0 ? 1 - cut / rowMass[i]! : 1;
    if (sfrTotal > 0) rows[i]!.young /= sfrTotal;
    if (regions) {
      left += rowMass[i]! - cut;
      if (taken[i]! > 0) lent += cut * regions[i]! / taken[i]!;
    }
    if (norms) rows[i]!.digNorm = norms[Math.min(norms.length - 1, Math.floor(i * norms.length / nR))]! * (1 - leaks.share);
  }
  const kept = wanted > removed ? removed / wanted : 1;
  for (const c of clouds) c.mass *= kept;
  const near = !catalogue && named && (ctx.params.localBubble ?? 0) > 0 ? nearClouds(k) : [];
  const components = [...clouds.flatMap(cloudComponents), ...near];
  const bubble = localBubble(ctx, k), profile = new Float32Array(8 * GAS_TABLE);
  for (let row = 0; row < GAS_TABLE; row++) {
    const r = rMinKpc * det.exp(lnSpan * (row + .5) / GAS_TABLE);
    const v = verticalAt(t.vertical, r), u25 = r / g.r25;
    const chill = Math.min(1, p.sigmaCold / dispersionHI(u25));
    const o = 8 * row;
    profile.set([v.H2.rms / 1000 / k, chill * v.HI.rms / 1000 / k, v.HI.rms / 1000 / k, shift[row]!], o);
    const mach = (s: number, c: number) => Math.sqrt(3) * s / c;
    profile.set([logVariance(mach(dispersionH2(u25, g), SOUND.H2)), logVariance(mach(p.sigmaCold, SOUND.HIcold)),
      logVariance(mach(dispersionHI(u25), SOUND.HIwarm)), logVariance(1)], o + 4);
  }
  const params = GasParams.write({
    geom: { rMin: rMinKpc / k, lnSpan, nR, nPhi },
    bubble0: bubble ? { x: bubble.centre[0]!, y: bubble.centre[1]!, z: bubble.centre[2]!, radius: bubble.radius } : { x: 0, y: 0, z: 0, radius: 0 },
    bubble1: bubble ? { north: bubble.north, south: bubble.south, shell: bubble.shell, on: 1 } : { north: 0, south: 0, shell: 0, on: 0 },
    misc: { lifted: t.epHeight / k, driving: p.drivingB, digHeight: (catalogue ? catalogueHeightKpc : DIG_HEIGHT_KPC) / k, digShare: DIG_FRACTION },
    profile,
    clouds: { count: components.length, halpha: HALPHA_PER_SFR / HALPHA_UNIT * sfrTotal, warm: 1 / p.warmDust, near: near.length },
  });
  const header = { rows, params, clouds: packClouds(components), rMin: rMinKpc / k, lnSpan, kept };
  return catalogue
    ? { ...header, lent: cloudsGoBack(ctx.params) ? lent / Math.max(left, 1e-30) : 0, leaks }
    : { ...header, leaks };
}

// source: cloud/galaxy-real gas-maps.ts spreadDig, the photons that escape the regions ionise gas a kiloparsec round them
export function* spreadIonised({ aux }: Pick<GasMaps, 'aux'>, { rows, rMin, lnSpan, leaks }: ReturnType<typeof prepareGasMaps>, nPhi: number, kpcPerUnit: number): Generator<void, void> {
  const nR = rows.length, m = Math.min(DIG_GRID, nR, nPhi), block = nR / m, sub = Math.max(1, nPhi / m), turn = 2 * Math.PI, rMinKpc = rMin * kpcPerUnit;
  const norm = digNorms(rMinKpc, lnSpan, m), src = new Float64Array(m * m), out = new Float64Array(m * m), table = digTable(rMinKpc, lnSpan, m);
  yield;
  const born = (i: number, phi: number) => {
    const x = (phi - rows[i]!.offset) / turn * nPhi - .5, j = Math.floor(x), at = (k: number) => aux[4 * (i * nPhi + ((k % nPhi) + nPhi) % nPhi) + 2]!;
    return at(j) + (x - j) * (at(j + 1) - at(j));
  };
  const cell = (i: number) => Math.PI * (rMinKpc * rMinKpc) * det.exp(2 * lnSpan * i / m) * det.expm1(2 * lnSpan / m) / m;
  for (let I = 0; I < m; I++, yield) for (let J = 0; J < m; J++) {
    let sum = 0, area = 0;
    for (let i = I * block; i < (I + 1) * block; i++) {
      const w = det.exp(2 * lnSpan * (i + .5) / nR);
      for (let q = 0; q < sub; q++) { sum += w * born(i, turn * (J + (q + .5) / sub) / m); area += w; }
    }
    src[I * m + J] = sum / area * cell(I) * norm[I]! * (1 - leaks.share) + (leaks.share > 0 ? leaks.grid[I * m + J]! : 0);
  }
  for (let I = 0; I < m; I++, yield) for (let J = 0; J < m; J++) {
    let sum = 0;
    for (let i = 0; i < m; i++) {
      const o = (I * m + i) * m;
      for (let j = 0; j < m; j++) sum += src[i * m + j]! * table[o + (J - j + m) % m]!;
    }
    out[I * m + J] = sum;
  }
  for (let i = 0; i < nR; i++, yield) for (let j = 0; j < nPhi; j++) {
    const x = Math.min(Math.max((i + .5) / nR * m - .5, 0), m - 1), a = Math.min(Math.floor(x), m - 2), y = (j + .5) / nPhi * m + rows[i]!.offset / turn * m - .5, b = Math.floor(y), g = y - b;
    const at = (row: number) => { const w = (k: number) => out[row * m + ((k % m) + m) % m]!; return w(b) * (1 - g) + w(b + 1) * g; };
    aux[4 * (i * nPhi + j) + 1] = at(a) + (x - a) * (at(a + 1) - at(a));
  }
}

export function solarRows(gas: AnalyticDiscGas) {
  const { rows, ...header } = prepareGasMaps(gas, gas.frame, GAS_MAP_R, GAS_MAP_PHI, false);
  const q = header.params;
  const u = det.log(q[GasParams.float('bubble0', 'x')]! / q[GasParams.float('geom', 'rMin')]!) / q[GasParams.float('geom', 'lnSpan')]!;
  const i = Math.max(0, Math.min(GAS_MAP_R - 2, Math.floor(u * GAS_MAP_R - .5)));
  q[GasParams.float('geom', 'nR')] = 2;
  return { maps: rasterRows(gas, gas.frame, rows.slice(i, i + 2), header, GAS_MAP_PHI),
    u, localU: (u * GAS_MAP_R - i) / 2 };
}

function hasClouds(w: ReturnType<typeof catalogueWeights>): w is ReturnType<typeof ringWeights> {
  return 'clumped' in w;
}

export const rasterRows = (...from: Parameters<typeof rasterSteps>): GasMaps => atOnce(rasterSteps(...from));

export function* rasterSteps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext,
  rows: ReturnType<typeof prepareGasMaps>['rows'], header: Omit<GasMaps, 'map' | 'aux'>, nPhi: number, catalogue = isAccepted(ctx.params)): Generator<void, GasMaps> {
  const weights = catalogue ? catalogueWeights : ringWeights;
  const nR = rows.length;
  const t = gas.tables, g = t.profiles;
  const patterns = armPatterns(ctx), solar = (ctx.params.localBubble ?? 0) > 0;
  const map = new Float32Array(4 * nR * nPhi);
  const aux = new Float32Array(4 * nR * nPhi);
  for (const [i, row] of rows.entries()) {
    const { r, offset } = row;
    let w: ReturnType<typeof catalogueWeights> | ReturnType<typeof ringWeights> = weights(patterns[0]!.ctx, gas.model, g, r, t.bar, nPhi, offset);
    if (patterns[1]) {
      const a = w, b = weights(patterns[1].ctx, gas.model, g, r, t.bar, nPhi, offset);
      const wa = patterns[0]!.weight, wb = patterns[1].weight;
      const blend = { HI: a.HI.map((x, j) => wa * x + wb * b.HI[j]!), H2: a.H2.map((x, j) => wa * x + wb * b.H2[j]!), W: a.W,
        cold: a.cold.map((x, j) => wa * x + wb * b.cold[j]!) };
      w = hasClouds(a) && hasClouds(b) ? { ...blend, clumped: a.clumped.map((x, j) => wa * x + wb * b.clumped[j]!) } : blend;
    }
    const clumped = hasClouds(w) ? w.clumped : undefined;
    for (let j = 0; j < nPhi; j++) {
      const o = 4 * (i * nPhi + j), h2 = w.H2[j]!, hi = row.atomic * w.HI[j]!, cold = w.cold[j]!;
      const phi = 2 * Math.PI * (j + .5) / nPhi + offset, left = !catalogue && solar ? 1 - measuredShare(r * det.cos(phi), r * det.sin(phi)) : 1;
      map[o] = !clumped ? row.diffuse * h2 : left * row.diffuse * Math.max(0, (h2 - (1 - p.diffuseH2) * clumped[j]!) / p.diffuseH2);
      map[o + 1] = left * cold * hi;
      map[o + 2] = (catalogue ? 1 : NEAR_WARM + (1 - NEAR_WARM) * left) * (1 - cold) * p.warmDust * hi;
      map[o + 3] = row.lifted * h2;
      aux[o] = evalYoungMidplaneZ(ctx, r / t.kpcPerUnit, 2 * Math.PI * (j + .5) / nPhi + offset);
      aux[o + 1] = row.young * h2;
      aux[o + 2] = row.young * h2;
      aux[o + 3] = !clumped ? row.clumped * h2 : left * row.clumped * clumped[j]!;
    }
    yield;
  }
  return { ...header, map, aux };
}
