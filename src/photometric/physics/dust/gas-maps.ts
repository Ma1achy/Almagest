// Face-on gas maps: the gas rules (gas-field.ts) rasterised once per galaxy
// onto a log-polar grid, as the face-on V optical depth of each phase. The
// dust density function (density.ts, dust-density.wgsl) samples them; it
// needs no other global pass. Log-polar keeps the cell about 1.2% of the
// radius in both directions, so a 100-300 pc arm lane is resolved from the
// nuclear ring to the outer disc.
import { isAccepted } from '../../generator';
import * as accepted from '../../generator/accepted/gas-maps';
import { params as p } from '../data/params';
import { armPatterns, localBubble, radialPair, ringWeights, type AnalyticDiscGas } from '../gas/gas-field';
import { HOLE_TWIST, STRUCTURE_TWIST } from '../gas/disc-structure';
import { KAPPA_D } from '../gas/metallicity';
import { GAS_TABLE, GasParams } from './gas-rows';
import { MSUN, M_H, PC, TAU_V_PER_H } from '../spectrum/domain';
import { leakedPhotons } from '../nebular/leaks';
import { atomicColumn, molecularColumn } from '../gas/profiles';
import { cloudComponents, nearClouds, measuredShare, NEAR_WARM, type Complex } from '../../subsystems/local-ism';
import { namedClouds } from './named-clouds';
import { dispersionHI, dispersionH2, verticalAt } from '../gas/vertical';
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

export const GAS_MAP_R = 512;
export const GAS_MAP_PHI = 512;
export { GAS_TABLE };
/** vec4s in the GasMapParams uniform (gas-rows.ts). */
export const GAS_PARAM_VEC4 = GasParams.rows;
/** vec4 rows per named cloud (named-clouds.ts). */
export const CLOUD_ROWS = 4;
/** Phases, in map channel order. */
export const GAS_PHASES = ['H2', 'HIcold', 'HIwarm', 'lifted'] as const;

export interface GasMaps {
  /** GAS_PARAM_VEC4 vec4s (see dust-density.wgsl GasMapParams). */
  params: Float32Array;
  /** rgba per texel, row-major [r][phi - arm phase(r)]: face-on tau_V of diffuse H2, cold HI, warm HI, lifted. */
  map: Float32Array;
  /** rgba per texel: r mid-plane z (scene units), g face-on source of the diffuse ionised layer and b young-star weight (both unit integral, per scene unit^2), a clumped molecular tau_V (face-on). */
  aux: Float32Array;
  /** Named clouds, CLOUD_ROWS vec4s each (named-clouds.ts); the count is params[4 * (GAS_PARAM_VEC4 - 1)], and the last params[4 * GAS_PARAM_VEC4 - 1] of them are the measured clouds near the Sun (nearClouds). */
  clouds: Float32Array;
  rMin: number;
  lnSpan: number;
}

// Isothermal sound speeds (km/s): 10 K molecular, 100 K cold and 8000 K
// warm atomic gas, as gas-dust.ts. The 3D Mach number of the layer's
// turbulence sets each phase's log-density variance, ln(1 + b^2 M^2)
// (Padoan & Nordlund 2011; Federrath+2008).
const SOUND = { H2: .19, HIcold: .8, HIwarm: 7.2 } as const;

/**
 * Calm share of warm atomic gas (vt-sample.wgsl VT_CALM), one less its density
 * contrast over the cold gas's, which the turbulent field has (rms 5.9; b M =
 * 6.1): isothermal turbulence has an rms of b M in both, so the contrast is
 * the ratio of their Mach numbers, taken at 0.6 R25 (0.13 to 0.22 over a disc).
 * The molecular gas is colder still (0.2 km/s), so it has none.
 * Not used by the march now: VT_CALM is 0 with the one-sum noise, so CALM_LOSS has no effect either.
 */
export const CALM = 1 - dispersionHI(.6) / SOUND.HIwarm / (p.sigmaCold / SOUND.HIcold);
/**
 * Hot gas breaks the warm gas up where stars form: what is still calm falls
 * as exp(-Q), Q the star formation rate over the Sun's, times this. Fitted:
 * with it the density field round the Sun has the spread per octave of scale of
 * the dust map of Edenhofer+2024 within 420 pc (disc/local.py).
 */
export const CALM_LOSS = 1.4;

// H-alpha per unit star formation, Kennicutt 1998 ARA&A 36 189 (Salpeter
// IMF): 1.26e41 erg/s per Msun/yr.
export const HALPHA_PER_SFR = 1.26e41;
// Both column and volume emissivity in cgs overflow f32. Restore this
// factor in double precision when converting the march output to flux.
export const HALPHA_UNIT = 1e41;
// Diffuse ionised gas: about half the H-alpha of a star-forming disc
// (Oey+2007 ApJ 661 801, mean 0.59 in SINGG). Its light goes as the square
// of the electrons' density, so it falls by e in a third of a kiloparsec
// while they reach 1 kpc (gas.json digHeight).
export const DIG_FRACTION = .5;
export const DIG_HEIGHT_KPC = p.digHeight;
/** How far up the disc's ionising light is taken to spread before the gas takes it: the height of the electrons [assumed]. */
export const DIG_REACH_KPC = 1;
/** Cells per side of the grid the layer's source is spread on; at z = 1 kpc cells under 1 kpc sum to within 0.2 %. */
export const DIG_GRID = 64;
/**
 * Share of a point source's ionising light that crosses a unit area at
 * height z and in-plane distance d: z / (2 pi (d^2 + z^2)^(3/2)), the flux
 * through a plane, whole over the plane. Evaluated at DIG_REACH_KPC, so
 * gas 1 kpc up is lit by the disc within about 1 kpc, not only by
 * the stars directly beneath it.
 */
export const digKernel = (d2: number, z: number) => z / (2 * Math.PI * (d2 + z * z) ** 1.5);

/** Hydrogen per cm^2 of 1 Msun/pc^2 of hydrogen. */
const H_PER_SIGMA = MSUN / PC ** 2 / M_H;
/**
 * Hydrogen atoms per cold-phase dust depth of the HI maps at GAS_TABLE log
 * radii, over 1 / TAU_V_PER_H: undoes the map's own dust-to-gas ratio, so
 * the 21 cm line sees the gas of the model whatever its metallicity. Warm gas
 * has a further 1 / warmDust (params). Zero where the disc has no dust.
 */
export function hydrogenPerDust(gas: AnalyticDiscGas, rMin: number, lnSpan: number) {
  const t = gas.tables;
  return Float32Array.from({ length: GAS_TABLE }, (_, i) => {
    const { dg } = radialPair(t, rMin * t.kpcPerUnit * Math.exp(lnSpan * (i + .5) / GAS_TABLE));
    return dg > 0 ? TAU_V_PER_H * H_PER_SIGMA / (p.helium * KAPPA_D * dg * (1 - t.ep)) : 0;
  });
}

/** Per grid ring: 1 / the kernel's sum over the map, so every photon stays in the layer. */
function digNorms(rMinKpc: number, lnSpan: number, m: number) {
  const r = Float64Array.from({ length: m }, (_, i) => rMinKpc * Math.exp(lnSpan * (i + .5) / m));
  const area = (i: number) => Math.PI * rMinKpc ** 2 * Math.exp(2 * lnSpan * i / m) * Math.expm1(2 * lnSpan / m) / m;
  return Array.from(r, (s) => {
    let sum = 0;
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++)
      sum += area(i) * digKernel(s * s + r[i]! ** 2 - 2 * s * r[i]! * Math.cos(2 * Math.PI * j / m), DIG_REACH_KPC);
    return 1 / sum;
  });
}

/**
 * What the mapped regions leak, on the layer's grid, each photon at its own cluster; share: how much of the
 * layer that feeds. The rest follows the young-star weight. Same units as a cell of spreadDig's source.
 */
function leakGrid(ctx: GalaxyStructureContext, layer: number, rMinKpc: number, lnSpan: number, m: number, k: number, norm: readonly number[]) {
  const grid = new Float32Array(m * m), clusters = ctx.hii?.clusters ?? [], total = clusters.reduce((a, c) => a + leakedPhotons(c), 0);
  const share = layer > 0 ? Math.min(1, total / layer) : 0;
  if (share > 0) for (const c of clusters) {
    const x = Math.log(Math.max(Math.hypot(c.centre[0], c.centre[1]) * k, rMinKpc) / rMinKpc) / lnSpan * m - .5, i = Math.min(Math.max(Math.floor(x), 0), m - 2);
    const y = Math.atan2(c.centre[1], c.centre[0]) / (2 * Math.PI) * m - .5, j = Math.floor(y), f = Math.min(Math.max(x - i, 0), 1), g = y - j;
    for (const [a, u] of [[i, 1 - f], [i + 1, f]] as const) for (const [b, v] of [[j, 1 - g], [j + 1, g]] as const)
      grid[a * m + ((b % m) + m) % m]! += share * k * k * leakedPhotons(c) / total * u * v * norm[a]!;
  }
  return { grid, share };
}

/** Spread the young-star weight (map frame, [r][phi - arm phase]) over the layer. CPU twin of gas-maps.wgsl digGather, digSpread, finish. */
function spreadDig(aux: Float32Array, leaks: { grid: Float32Array; share: number }, offsets: readonly number[], nPhi: number, rMinKpc: number, lnSpan: number) {
  const nR = offsets.length, m = Math.min(DIG_GRID, nR, nPhi), block = nR / m, sub = Math.max(1, nPhi / m), turn = 2 * Math.PI;
  const norm = digNorms(rMinKpc, lnSpan, m), src = new Float64Array(m * m), out = new Float64Array(m * m);
  const at = (i: number, phi: number) => {
    const x = (phi - offsets[i]!) / turn * nPhi - .5, j = Math.floor(x), f = x - j, w = (k: number) => aux[4 * (i * nPhi + ((k % nPhi) + nPhi) % nPhi) + 2]!;
    return w(j) + f * (w(j + 1) - w(j));
  };
  const r = (i: number) => rMinKpc * Math.exp(lnSpan * (i + .5) / m), cell = (i: number) => Math.PI * rMinKpc ** 2 * Math.exp(2 * lnSpan * i / m) * Math.expm1(2 * lnSpan / m) / m;
  for (let I = 0; I < m; I++) for (let J = 0; J < m; J++) {
    let s = 0, a = 0;
    for (let i = I * block; i < (I + 1) * block; i++) {
      const w = Math.exp(2 * lnSpan * (i + .5) / nR);
      for (let q = 0; q < sub; q++) { s += w * at(i, turn * (J + (q + .5) / sub) / m); a += w; }
    }
    src[I * m + J] = s / a * cell(I) * norm[I]! * (1 - leaks.share) + leaks.grid[I * m + J]!;
  }
  for (let I = 0; I < m; I++) for (let J = 0; J < m; J++) {
    let s = 0;
    for (let i = 0; i < m; i++) {
      const p = r(I) ** 2 + r(i) ** 2, q = 2 * r(I) * r(i);
      for (let j = 0; j < m; j++) s += src[i * m + j]! * digKernel(p - q * Math.cos(turn * (J - j) / m), DIG_REACH_KPC);
    }
    out[I * m + J] = s;
  }
  for (let i = 0; i < nR; i++) for (let j = 0; j < nPhi; j++) {
    const x = Math.min(Math.max((i + .5) / nR * m - .5, 0), m - 1), a = Math.min(Math.floor(x), m - 2), f = x - a;
    const y = (j + .5) / nPhi * m + offsets[i]! / turn * m - .5, b = Math.floor(y), g = y - b, wrap = (k: number) => ((k % m) + m) % m;
    const v = (k: number) => out[k * m + wrap(b)]! * (1 - g) + out[k * m + wrap(b + 1)]! * g;
    aux[4 * (i * nPhi + j) + 1] = v(a) + f * (v(a + 1) - v(a));
  }
}

/** Log-density variance of supersonic isothermal turbulence. */
export const logVariance = (mach: number) => Math.log(1 + p.drivingB ** 2 * mach * mach);

/** V optical depth per pc of 1 H per cm^3 at solar dust (4.88e-22 cm^2 per H). */
export const TAU_PER_H = 4.88e-22 * 3.085677581e18;

// Both rasterisers share the radial solve. Each azimuthal response has
// unit mean, so the SFR integral and the mass available to named clouds
// are known before dispatch, without reading any GPU texels back.
export function prepareGasMaps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext, nR: number, nPhi: number, named: boolean) {
  if (isAccepted(ctx.params)) return accepted.prepareGasMaps(gas, ctx, nR, nPhi, named);
  const t = gas.tables, g = t.profiles, k = t.kpcPerUnit;
  const rMinKpc = .02, rMaxKpc = t.maxR;
  const lnSpan = Math.log(rMaxKpc / rMinKpc);
  // Scene-unit area of a full log-polar row.
  const rowArea = (i: number) => {
    const lo = rMinKpc * Math.exp(lnSpan * i / nR) / k, hi = rMinKpc * Math.exp(lnSpan * (i + 1) / nR) / k;
    return Math.PI * (hi * hi - lo * lo);
  };
  // Rows are stored in a wound frame: azimuth minus the mean winding of the
  // patches and holes (disc-structure.ts) at that radius (linear between
  // GAS_TABLE knots), so bilinear interpolation between rows follows them
  // instead of combing them into beads. The arms wind faster, but their
  // lanes are several rows' shift wide in azimuth.
  const shift = new Float64Array(GAS_TABLE);
  for (let row = 0; row < GAS_TABLE; row++) {
    const r = rMinKpc * Math.exp(lnSpan * (row + .5) / GAS_TABLE);
    shift[row] = ctx.winding * (STRUCTURE_TWIST + HOLE_TWIST) / 2 * Math.log(r);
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
  const rowMass = new Float64Array(nR), taken = new Float64Array(nR);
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
  // The giant clouds and clumps round young clusters (volume/hii-clusters.ts) take theirs the same way,
  // over a wider ring [A]: a complex gathers its gas over about a kiloparsec.
  for (const c of named ? ctx.hii?.clusters ?? [] : []) if (c.cloudGas) {
    const at = Math.hypot(c.cloudAt[0], c.cloudAt[1]) * k;
    const w = Array.from(rowMass, (m, i) => m * Math.exp(-.5 * ((rows[i]!.r - at) / .6) ** 2));
    const sum = w.reduce((a, b) => a + b, 0), mass = c.cloudGas * TAU_PER_H * 10 ** c.logZ / (1000 * k) ** 2;
    if (sum > 0) for (let i = 0; i < nR; i++) taken[i]! += mass * w[i]! / sum;
  }
  let removed = 0, wanted = 0;
  const norms = digNorms(rMinKpc, lnSpan, Math.min(DIG_GRID, nR, nPhi));
  const leaks = leakGrid(ctx, gas.ionised?.diffuse ?? 0, rMinKpc, lnSpan, norms.length, k, norms);
  for (let i = 0; i < nR; i++) {
    const cut = Math.min(taken[i]!, rowMass[i]!);
    removed += cut;
    wanted += taken[i]!;
    rows[i]!.clumped *= rowMass[i]! > 0 ? 1 - cut / rowMass[i]! : 1;
    if (sfrTotal > 0) rows[i]!.young /= sfrTotal;
    rows[i]!.digNorm = norms[Math.min(norms.length - 1, Math.floor(i * norms.length / nR))]! * (1 - leaks.share);
  }
  // Where a row had less clumped dust than its clouds, shrink them all.
  const kept = wanted > removed ? removed / wanted : 1;
  for (const c of clouds) c.mass *= kept;
  // The clouds measured round the Sun hold what the map leaves out there (rasterRows), so they take nothing from the rings.
  const near = named && (ctx.params.localBubble ?? 0) > 0 ? nearClouds(k) : [];
  const components = [...clouds.flatMap(cloudComponents), ...near];
  const bubble = localBubble(ctx, k), profile = new Float32Array(8 * GAS_TABLE);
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
    // halpha (10^41 erg/s): of the whole disc's star formation; multiplies the two unit-integral weights.
    clouds: { count: components.length, halpha: HALPHA_PER_SFR / HALPHA_UNIT * sfrTotal, warm: 1 / p.warmDust, near: near.length },
  });
  return { rows, params, clouds: packClouds(components), rMin: rMinKpc / k, lnSpan, kept, leaks };
}

/**
 * Rasterise the gas rules. nR x nPhi defaults to the full 512^2; a coarse
 * map (64^2, 128^2) serves the first frame of an edit while the full one
 * builds. The size travels in GasMapParams.geom.zw.
 */
export function buildGasMaps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame, nR = GAS_MAP_R, nPhi = GAS_MAP_PHI,
  named = true): GasMaps {
  if (isAccepted(ctx.params)) return accepted.buildGasMaps(gas, ctx, nR, nPhi, named);
  const { rows, ...header } = prepareGasMaps(gas, ctx, nR, nPhi, named);
  const maps = rasterRows(gas, ctx, rows, header, nPhi);
  spreadDig(maps.aux, header.leaks, rows.map((q) => q.offset), nPhi, header.rMin * gas.kpcPerUnit, header.lnSpan);
  return maps;
}

// Retain the original radial coordinates in the height table even for
// a small window. Only the two bracketing rings are needed at the Sun.
export function solarRows(gas: AnalyticDiscGas) {
  if (isAccepted(gas.frame.params)) return accepted.solarRows(gas);
  const { rows, ...header } = prepareGasMaps(gas, gas.frame, GAS_MAP_R, GAS_MAP_PHI, false);
  const q = header.params;
  const u = Math.log(q[4]! / q[0]!) / q[1]!;
  const i = Math.max(0, Math.min(GAS_MAP_R - 2, Math.floor(u * GAS_MAP_R - .5)));
  q[2] = 2;
  return { maps: rasterRows(gas, gas.frame, rows.slice(i, i + 2), header, GAS_MAP_PHI),
    u, localU: (u * GAS_MAP_R - i) / 2 };
}

function rasterRows(gas: AnalyticDiscGas, ctx: GalaxyStructureContext,
  rows: ReturnType<typeof prepareGasMaps>['rows'], header: Omit<GasMaps, 'map' | 'aux'>, nPhi: number): GasMaps {
  const nR = rows.length;
  const t = gas.tables, g = t.profiles;
  const patterns = armPatterns(ctx), solar = (ctx.params.localBubble ?? 0) > 0;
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
        cold: a.cold.map((x, j) => wa * x + wb * b.cold[j]!), clumped: a.clumped.map((x, j) => wa * x + wb * b.clumped[j]!) };
    }
    for (let j = 0; j < nPhi; j++) {
      const o = 4 * (i * nPhi + j), h2 = w.H2[j]!, hi = row.atomic * w.HI[j]!, cold = w.cold[j]!;
      const phi = 2 * Math.PI * (j + .5) / nPhi + offset, left = solar ? 1 - measuredShare(r * Math.cos(phi), r * Math.sin(phi)) : 1;
      map[o] = left * row.diffuse * Math.max(0, (h2 - (1 - p.diffuseH2) * w.clumped[j]!) / p.diffuseH2);
      map[o + 1] = left * cold * hi;
      map[o + 2] = (NEAR_WARM + (1 - NEAR_WARM) * left) * (1 - cold) * p.warmDust * hi;
      map[o + 3] = row.lifted * h2;
      aux[o] = evalYoungMidplaneZ(ctx, r / t.kpcPerUnit, 2 * Math.PI * (j + .5) / nPhi + offset);
      aux[o + 1] = row.young * h2;
      aux[o + 2] = row.young * h2;
      aux[o + 3] = left * row.clumped * w.clumped[j]!;
    }
  }
  return { ...header, map, aux };
}

/** Pack clouds as CLOUD_ROWS vec4s each. */
export function packClouds<T extends Complex>(clouds: T[]): Float32Array {
  const data = new Float32Array(4 * CLOUD_ROWS * Math.max(1, clouds.length));
  for (const [i, c] of clouds.entries()) {
    const o = 4 * CLOUD_ROWS * i;
    data.set([...c.centre, c.mass], o);
    for (let a = 0; a < 3; a++) data.set([...c.axes[a]!, c.sigma[a]!], o + 4 * (a + 1));
  }
  return data;
}
