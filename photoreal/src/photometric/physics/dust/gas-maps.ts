// Face-on gas maps: the gas rules (gas-field.ts) rasterised once per galaxy
// onto a log-polar grid, as the face-on V optical depth of each phase. The
// dust density function (density.ts, dust-density.wgsl) samples them; it
// needs no other global pass. Log-polar keeps the cell about 1.2% of the
// radius in both directions, so a 100-300 pc arm lane is resolved from the
// nuclear ring to the outer disc.
import { params as p } from '../data/params';
import { armPatterns, localBubble, radialPair, ringWeights, type AnalyticDiscGas } from '../gas/gas-field';
import { KAPPA_D } from '../gas/metallicity';
import { molecularColumn } from '../gas/profiles';
import { namedClouds, type NamedCloud } from './named-clouds';
import { dispersionHI, dispersionH2, verticalAt } from '../gas/vertical';
import { evalSpiralKinematics, evalYoungMidplaneZ, spiralArmAngleAtR, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

export const GAS_MAP_R = 512;
export const GAS_MAP_PHI = 512;
/** Radial rows of the per-phase height and Mach table (uniform). */
export const GAS_TABLE = 64;
/** vec4s in the GasMapParams uniform: geometry, bubble x2, mach, height and Mach-variance rows, then the cloud count. */
export const GAS_PARAM_VEC4 = 4 + 2 * GAS_TABLE + 1;
/** vec4 rows per named cloud (named-clouds.ts). */
export const CLOUD_ROWS = 4;
/** Phases, in map channel order. */
export const GAS_PHASES = ['H2', 'HIcold', 'HIwarm', 'lifted'] as const;

export interface GasMaps {
  /** GAS_PARAM_VEC4 vec4s (see dust-density.wgsl GasMapParams). */
  params: Float32Array;
  /** rgba per texel, row-major [r][phi - arm phase(r)]: face-on tau_V of diffuse H2, cold HI, warm HI, lifted. */
  map: Float32Array;
  /** rgba per texel: r mid-plane z (scene units), g face-on H-alpha of star formation (erg/s per scene unit^2), b young-star weight (unit integral, per scene unit^2), a clumped molecular tau_V (face-on). */
  aux: Float32Array;
  /** Named clouds, CLOUD_ROWS vec4s each (named-clouds.ts); the count is params[4 * (GAS_PARAM_VEC4 - 1)]. */
  clouds: Float32Array;
  rMin: number;
  lnSpan: number;
}

// Isothermal sound speeds (km/s): 10 K molecular, 100 K cold and 8000 K
// warm atomic gas, as gas-dust.ts. The 3D Mach number of the layer's
// turbulence sets each phase's log-density variance, ln(1 + b^2 M^2)
// (Padoan & Nordlund 2011; Federrath+2008).
const SOUND = { H2: .19, HIcold: .8, HIwarm: 7.2 } as const;

// H-alpha per unit star formation, Kennicutt 1998 ARA&A 36 189 (Salpeter
// IMF): 1.26e41 erg/s per Msun/yr.
export const HALPHA_PER_SFR = 1.26e41;
// Diffuse ionised gas: about half the H-alpha of a star-forming disc
// (Oey+2007 ApJ 661 801, mean 0.59 in SINGG), in a layer of ~1 kpc scale
// height (Reynolds layer; Haffner+1999 ApJ 523 223).
export const DIG_FRACTION = .5;
export const DIG_HEIGHT_KPC = 1;

/** Log-density variance of supersonic isothermal turbulence. */
export const logVariance = (mach: number) => Math.log(1 + p.drivingB ** 2 * mach * mach);

/**
 * Rasterise the gas rules. nR x nPhi defaults to the full 512^2; a coarse
 * map (64^2, 128^2) serves the first frame of an edit while the full one
 * builds. The size travels in GasMapParams.geom.zw.
 */
export function buildGasMaps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame, nR = GAS_MAP_R, nPhi = GAS_MAP_PHI,
  named = true): GasMaps {
  const t = gas.tables, g = t.profiles, k = t.kpcPerUnit;
  const rMinKpc = .02, rMaxKpc = t.maxR;
  const lnSpan = Math.log(rMaxKpc / rMinKpc);
  const patterns = armPatterns(ctx);
  const map = new Float32Array(4 * nR * nPhi);
  const aux = new Float32Array(4 * nR * nPhi);
  let sfrTotal = 0;
  // Scene-unit area of a log-polar cell in row i.
  const cellArea = (i: number) => {
    const lo = rMinKpc * Math.exp(lnSpan * i / nR) / k, hi = rMinKpc * Math.exp(lnSpan * (i + 1) / nR) / k;
    return Math.PI * (hi * hi - lo * lo) / nPhi;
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
  for (let i = 0; i < nR; i++) {
    const r = rMinKpc * Math.exp(lnSpan * (i + .5) / nR);
    const offset = shiftAt((i + .5) / nR);
    // The same arm, bar and wake response as the 64-bin mesh, at map resolution.
    let w = ringWeights(patterns[0]!.ctx, gas.model, g, r, t.bar, nPhi, offset);
    if (patterns[1]) {
      const a = w, b = ringWeights(patterns[1].ctx, gas.model, g, r, t.bar, nPhi, offset);
      const wa = patterns[0]!.weight, wb = patterns[1].weight;
      w = { HI: a.HI.map((x, j) => wa * x + wb * b.HI[j]!), H2: a.H2.map((x, j) => wa * x + wb * b.H2[j]!), W: a.W,
        cold: a.cold.map((x, j) => wa * x + wb * b.cold[j]!) };
    }
    const pair = radialPair(t, r);
    const hi = g.hi0 * Math.exp(-Math.max(0, r - g.rb) / g.hOut);
    const h2 = molecularColumn(g, r) / g.masses.mH2;
    const lift = (1 - pair.f) * pair.a.lift + pair.f * pair.b.lift;
    const kd = KAPPA_D * pair.dg, ep = t.ep;
    for (let j = 0; j < nPhi; j++) {
      const o = 4 * (i * nPhi + j);
      const sHI = w.HI[j]! * hi, sH2 = w.H2[j]! * h2;
      // Molecular dust: the diffuse molecular disc (Pety+2013) stays in the
      // smooth map; the rest is the clumped component (clouds), in aux.w.
      const h2Dust = kd * (1 - ep) * sH2 * t.mH2;
      map[o] = p.diffuseH2 * h2Dust;
      aux[o + 3] = (1 - p.diffuseH2) * h2Dust;
      // Cold and warm HI from the local pressure (gas-field.ts coldFraction);
      // the warm phase at its depleted dust-to-gas ratio.
      const cold = w.cold[j]!;
      map[o + 1] = kd * (1 - ep) * cold * sHI;
      map[o + 2] = kd * (1 - ep) * (1 - cold) * p.warmDust * sHI;
      // Lifted dust follows where superbubbles break out (gas-field.ts column).
      map[o + 3] = pair.dg ? KAPPA_D * sH2 * lift * ep * t.dustMass : 0;
      const phi = 2 * Math.PI * (j + .5) / nPhi + offset;
      aux[o] = evalYoungMidplaneZ(ctx, r / k, phi);
      // Star formation follows the molecular gas at the galaxy's depletion
      // time (Leroy+2013, or mH2 / measured SFR): Msun / yr per scene unit^2.
      const sfr = sH2 * t.mH2 * 1e6 / t.depletion * k * k;
      aux[o + 1] = HALPHA_PER_SFR * sfr;
      aux[o + 2] = sfr;
      sfrTotal += sfr * cellArea(i);
    }
  }
  // Young-star weight: unit integral over the disc.
  if (sfrTotal > 0) for (let o = 2; o < aux.length; o += 4) aux[o]! /= sfrTotal;
  // Named clouds take their dust out of the clumped map nearby: within a
  // radial Gaussian of the field's top period (0.6 kpc) or three cloud
  // sigmas, in proportion to the clumped mass there, so the mean is kept.
  const clouds = named ? namedClouds(gas, ctx) : [];
  const rowMass = new Float64Array(nR), taken = new Float64Array(nR);
  for (let i = 0; i < nR; i++) for (let j = 0; j < nPhi; j++) rowMass[i]! += aux[4 * (i * nPhi + j) + 3]! * cellArea(i);
  for (const c of clouds) {
    const width = Math.max(.3, 3 * c.sigma[0] * k);
    const w = Array.from(rowMass, (m, i) => m * Math.exp(-.5 * ((rMinKpc * Math.exp(lnSpan * (i + .5) / nR) - c.rKpc) / width) ** 2));
    const sum = w.reduce((a, b) => a + b, 0);
    if (sum > 0) for (let i = 0; i < nR; i++) taken[i]! += c.mass * w[i]! / sum;
  }
  let removed = 0, wanted = 0;
  for (let i = 0; i < nR; i++) {
    const cut = Math.min(taken[i]!, rowMass[i]!);
    removed += cut;
    wanted += taken[i]!;
    const keep = rowMass[i]! > 0 ? 1 - cut / rowMass[i]! : 1;
    for (let j = 0; j < nPhi; j++) aux[4 * (i * nPhi + j) + 3]! *= keep;
  }
  // Where a row had less clumped dust than its clouds, shrink them all.
  if (wanted > removed) for (const c of clouds) c.mass *= removed / wanted;
  const params = new Float32Array(4 * GAS_PARAM_VEC4);
  params[4 * (GAS_PARAM_VEC4 - 1)] = clouds.length;
  params.set([rMinKpc / k, lnSpan, nR, nPhi], 0);
  const bubble = localBubble(ctx, k);
  if (bubble) params.set([...bubble.centre, bubble.radius, bubble.north, bubble.south, bubble.shell, 1], 4);
  params.set([p.epHeight / k, p.drivingB, DIG_HEIGHT_KPC / k, DIG_FRACTION], 12);
  // Radial rows at the map's log radii: Gaussian rms heights (scene units)
  // and per-phase log-density variance.
  for (let row = 0; row < GAS_TABLE; row++) {
    const r = rMinKpc * Math.exp(lnSpan * (row + .5) / GAS_TABLE);
    const v = verticalAt(t.vertical, r), u25 = r / g.r25;
    const chill = Math.min(1, p.sigmaCold / dispersionHI(u25));
    const o = 4 * (4 + 2 * row);
    params.set([v.H2.rms / 1000 / k, chill * v.HI.rms / 1000 / k, v.HI.rms / 1000 / k, shift[row]!], o);
    const mach = (s: number, c: number) => Math.sqrt(3) * s / c;
    params.set([logVariance(mach(dispersionH2(u25), SOUND.H2)), logVariance(mach(p.sigmaCold, SOUND.HIcold)),
      logVariance(mach(dispersionHI(u25), SOUND.HIwarm)), logVariance(1)], o + 4);
  }
  return { params, map, aux, clouds: packClouds(clouds), rMin: rMinKpc / k, lnSpan };
}

/** Pack clouds as CLOUD_ROWS vec4s each. */
export function packClouds(clouds: NamedCloud[]): Float32Array {
  const data = new Float32Array(4 * CLOUD_ROWS * Math.max(1, clouds.length));
  for (const [i, c] of clouds.entries()) {
    const o = 4 * CLOUD_ROWS * i;
    data.set([...c.centre, c.mass], o);
    for (let a = 0; a < 3; a++) data.set([...c.axes[a]!, c.sigma[a]!], o + 4 * (a + 1));
  }
  return data;
}
