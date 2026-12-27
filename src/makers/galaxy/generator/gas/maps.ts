/** The accepted gas maps, as in f69cebb74, in the rows of today. Used through makers/galaxy/physics/dust/gas/maps.ts. */
// Face-on gas maps: the gas rules (gas-field.ts) rasterised once per galaxy
// onto a log-polar grid, as the face-on V optical depth of each phase. The
// dust density function (density.ts, dust-density.wgsl) samples them; it
// needs no other global pass. Log-polar keeps the cell about 1.2% of the
// radius in both directions, so a 100-300 pc arm lane is resolved from the
// nuclear ring to the outer disc.
import { DIG_HEIGHT_KPC, params as p } from '../params';
import { GAS_TABLE, GasParams } from '../../physics/dust/gas/rows';
import { DIG_FRACTION, DIG_GRID, GAS_MAP_PHI, GAS_MAP_R, HALPHA_PER_SFR, HALPHA_UNIT, logVariance, packClouds, TAU_PER_H } from '../../physics/dust/gas/map-parts';
import type { GasMaps } from '../../physics/dust/gas/maps';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import { armPatterns, localBubble, radialPair, ringWeights } from './field';
import { KAPPA_D } from '../../physics/gas/light/metallicity';
import { atomicColumn, molecularColumn } from '../../physics/gas/profiles';
import { cloudComponents } from '../../subsystems/local-ism';
import { cloudsGoBack } from '../index';
import { namedClouds } from './named-clouds';
import { dispersionHI, dispersionH2, verticalAt } from '../../physics/gas/flow/vertical';
import { evalSpiralKinematics, evalYoungMidplaneZ, spiralArmAngleAtR, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

// Isothermal sound speeds (km/s): 10 K molecular, 100 K cold and 8000 K
// warm atomic gas, as gas-dust.ts. The 3D Mach number of the layer's
// turbulence sets each phase's log-density variance, ln(1 + b^2 M^2)
// (Padoan & Nordlund 2011; Federrath+2008).
const SOUND = { H2: .19, HIcold: .8, HIwarm: 7.2 } as const;

// Both rasterisers share the radial solve. Each azimuthal response has
// unit mean, so the SFR integral and the mass available to named clouds
// are known before dispatch, without reading any GPU texels back.
export function prepareGasMaps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext, nR: number, nPhi: number, named: boolean) {
  const t = gas.tables, g = t.profiles, k = t.kpcPerUnit;
  const rMinKpc = .02, rMaxKpc = t.maxR;
  const lnSpan = Math.log(rMaxKpc / rMinKpc);
  // Scene-unit area of a full log-polar row.
  const rowArea = (i: number) => {
    const lo = rMinKpc * Math.exp(lnSpan * i / nR) / k, hi = rMinKpc * Math.exp(lnSpan * (i + 1) / nR) / k;
    return Math.PI * (hi * hi - lo * lo);
  };
  // Rows are stored in the arm's frame: azimuth minus the arm phase at that
  // radius (linear between GAS_TABLE knots), so bilinear interpolation
  // between rows follows a lane instead of combing it into beads.
  const shift = new Float64Array(GAS_TABLE);
  for (let row = 0; row < GAS_TABLE; row++) {
    const r = rMinKpc * Math.exp(lnSpan * (row + .5) / GAS_TABLE) / k;
    const a = ctx.armsEff ? spiralArmAngleAtR(ctx, 0, r, evalSpiralKinematics(ctx, r).dustPhaseRad) : 0;
    shift[row] = row ? a - 2 * Math.PI * Math.round((a - shift[row - 1]!) / (2 * Math.PI)) : a;
  }
  const shiftAt = (u: number) => {
    const x = Math.min(Math.max(u * GAS_TABLE - .5, 0), GAS_TABLE - 1);
    const i = Math.min(Math.floor(x), GAS_TABLE - 2);
    return Math.fround(shift[i]! + (x - i) * (shift[i + 1]! - shift[i]!));
  };
  // Named clouds take their dust out of the clumped map nearby: within a
  // radial Gaussian of 0.3 kpc or three cloud
  // sigmas, in proportion to the clumped mass there, so the mean is kept.
  const clouds = named ? namedClouds(gas, ctx) : [];
  const rowMass = new Float64Array(nR), taken = new Float64Array(nR), regions = new Float64Array(nR);
  let sfrTotal = 0;
  const rows = Array.from({ length: nR }, (_, i) => {
    const r = rMinKpc * Math.exp(lnSpan * (i + .5) / nR);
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
    const w = Array.from(rowMass, (m, i) => m * Math.exp(-.5 * ((rows[i]!.r - c.rKpc) / width) ** 2));
    const sum = w.reduce((a, b) => a + b, 0);
    if (sum > 0) for (let i = 0; i < nR; i++) taken[i]! += c.mass * w[i]! / sum;
  }
  // The clouds and clumps round young clusters (makers/galaxy/scene/regions/hii-clusters.ts) take their gas from the map as well.
  for (const c of named ? ctx.hii?.clusters ?? [] : []) if (c.cloudGas) {
    const at = Math.hypot(c.cloudAt[0], c.cloudAt[1]) * k;
    const w = Array.from(rowMass, (m, i) => m * Math.exp(-.5 * ((rows[i]!.r - at) / .6) ** 2));
    const sum = w.reduce((a, b) => a + b, 0), mass = c.cloudGas * TAU_PER_H * 10 ** c.logZ / (1000 * k) ** 2;
    if (sum > 0) for (let i = 0; i < nR; i++) { const m = mass * w[i]! / sum; taken[i]! += m; regions[i]! += m; }
  }
  let removed = 0, wanted = 0, lent = 0, left = 0;
  for (let i = 0; i < nR; i++) {
    const cut = Math.min(taken[i]!, rowMass[i]!);
    removed += cut;
    wanted += taken[i]!;
    left += rowMass[i]! - cut;
    if (taken[i]! > 0) lent += cut * regions[i]! / taken[i]!;
    rows[i]!.clumped *= rowMass[i]! > 0 ? 1 - cut / rowMass[i]! : 1;
    if (sfrTotal > 0) rows[i]!.young /= sfrTotal;
  }
  // Where a row had less clumped dust than its clouds, shrink them all.
  const kept = wanted > removed ? removed / wanted : 1;
  for (const c of clouds) c.mass *= kept;
  const components = clouds.flatMap(cloudComponents), bubble = localBubble(ctx, k), profile = new Float32Array(8 * GAS_TABLE);
  // Radial rows at the map's log radii: rms heights (scene units)
  // and per-phase log-density variance.
  for (let row = 0; row < GAS_TABLE; row++) {
    const r = rMinKpc * Math.exp(lnSpan * (row + .5) / GAS_TABLE);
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
    misc: { lifted: t.epHeight / k, driving: p.drivingB, digHeight: DIG_HEIGHT_KPC / k, digShare: DIG_FRACTION },
    profile,
    clouds: { count: components.length, halpha: HALPHA_PER_SFR / HALPHA_UNIT * sfrTotal, warm: 1 / p.warmDust, near: 0 },
  });
  // The diffuse ionised layer lies over its own stars here, not spread by their light's reach.
  return { rows, params, clouds: packClouds(components), rMin: rMinKpc / k, lnSpan, kept, lent: cloudsGoBack(ctx.params) ? lent / Math.max(left, 1e-30) : 0, leaks: { grid: new Float32Array(DIG_GRID * DIG_GRID), share: 0 } };
}

/**
 * Rasterise the gas rules. nR x nPhi defaults to the full 512^2; a coarse
 * map (64^2, 128^2) serves the first frame of an edit while the full one
 * builds. The size travels in GasMapParams.geom.zw.
 */
export function buildGasMaps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame, nR = GAS_MAP_R, nPhi = GAS_MAP_PHI,
  named = true): GasMaps {
  const { rows, ...header } = prepareGasMaps(gas, ctx, nR, nPhi, named);
  return rasterRows(gas, ctx, rows, header, nPhi);
}

// Retain the original radial coordinates in the height table even for
// a small window. Only the two bracketing rings are needed at the Sun.
export function solarRows(gas: AnalyticDiscGas) {
  const { rows, ...header } = prepareGasMaps(gas, gas.frame, GAS_MAP_R, GAS_MAP_PHI, false);
  const q = header.params;
  const at = (row: 'geom' | 'bubble0', name: string) => (GasParams.float as (r: string, n: string) => number)(row, name);
  const u = Math.log(q[at('bubble0', 'x')]! / q[at('geom', 'rMin')]!) / q[at('geom', 'lnSpan')]!;
  const i = Math.max(0, Math.min(GAS_MAP_R - 2, Math.floor(u * GAS_MAP_R - .5)));
  q[at('geom', 'nR')] = 2;
  return { maps: rasterRows(gas, gas.frame, rows.slice(i, i + 2), header, GAS_MAP_PHI),
    u, localU: (u * GAS_MAP_R - i) / 2 };
}

function rasterRows(gas: AnalyticDiscGas, ctx: GalaxyStructureContext,
  rows: ReturnType<typeof prepareGasMaps>['rows'], header: Omit<GasMaps, 'map' | 'aux'>, nPhi: number): GasMaps {
  const nR = rows.length;
  const t = gas.tables, g = t.profiles;
  const patterns = armPatterns(ctx);
  const map = new Float32Array(4 * nR * nPhi);
  const aux = new Float32Array(4 * nR * nPhi);
  for (const [i, row] of rows.entries()) {
    const { r, offset } = row;
    // The same arm, bar and wake response as the 64-bin mesh, at map resolution.
    let w = ringWeights(patterns[0]!.ctx, gas.model, g, r, t.bar, nPhi, offset);
    if (patterns[1]) {
      const a = w, b = ringWeights(patterns[1].ctx, gas.model, g, r, t.bar, nPhi, offset);
      const wa = patterns[0]!.weight, wb = patterns[1].weight;
      w = { HI: a.HI.map((x, j) => wa * x + wb * b.HI[j]!), H2: a.H2.map((x, j) => wa * x + wb * b.H2[j]!), W: a.W,
        cold: a.cold.map((x, j) => wa * x + wb * b.cold[j]!) };
    }
    for (let j = 0; j < nPhi; j++) {
      const o = 4 * (i * nPhi + j), h2 = w.H2[j]!, hi = row.atomic * w.HI[j]!, cold = w.cold[j]!;
      map[o] = row.diffuse * h2;
      map[o + 1] = cold * hi;
      map[o + 2] = (1 - cold) * p.warmDust * hi;
      map[o + 3] = row.lifted * h2;
      aux[o] = evalYoungMidplaneZ(ctx, r / t.kpcPerUnit, 2 * Math.PI * (j + .5) / nPhi + offset);
      aux[o + 1] = row.young * h2;
      aux[o + 2] = row.young * h2;
      aux[o + 3] = row.clumped * h2;
    }
  }
  return { ...header, map, aux };
}
