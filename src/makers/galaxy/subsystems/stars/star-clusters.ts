import { VolumeKind } from '../../types';
import { galaxyScale } from '../../scene/units';
import * as clouds from '../../physics/gas/clouds';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import { birthplace, sceneDust } from '../../physics/gas/birthplace';
import { carried, placeContext } from '../../physics/gas/flow/place-disc';
import { ASSOCIATION_LIFE, lightPerFormed, youngPlace } from '../../physics/galaxy-model';
import { oh12 } from '../../physics/gas/light/metallicity';
import { freeMyr, T_ASSEMBLE } from '../../physics/nebular/front';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../core/stream/names';
import { SplatArchetype, SplatComponent } from '../../types';
import {
  barHook,
  boxMullerF32,
  evalYoungMidplaneZ,
  evalSpiralKinematics,
  quatFromTangentAndNormal,
  sampleSfComplexHub,
  smoothstep01,
  type GalaxyStructureContext,
} from '../galaxy-field';
import type { SplatBufferWriter } from '../writer';

// ISM interface. The molecular rank supplies kpc and radians and sigma
// supplies H2 in solar masses per pc². Legacy fields only supply sigma.
type MolecularSites = {
  molecularSite?(field: AnalyticDiscGas, id: number, seed: number): { r: number; phi: number };
};
const sites = clouds as typeof clouds & MolecularSites;

export function associationClock(seed: number, index: number, timeMyr: number) {
  // A slot hosts successive generations. At replacement both the fading
  // association and the emerging one have zero weight and derivative.
  const phase = clouds.random(seed, index, 10) * 72 + timeMyr;
  const generation = Math.floor(phase / 72);
  const ageMyr = phase - generation * 72;
  // Lights up while the stars assemble (T_ASSEMBLE); its birth cloud hides it after that, not this weight.
  const active = smoothstep01(0, T_ASSEMBLE, ageMyr) * (1 - smoothstep01(49, 72, ageMyr));
  return { generation, ageMyr, weight: active / (1 + (ageMyr / 9) ** 1.25) };
}

/**
 * What holds back or favours births at a radius, and light at the place (x, y) it has moved to: tides of a hot
 * spheroid (by how much is assumed, a factor of two; a nuclear ring is where they do not), gas removed from the
 * outer disc, shear along the bar.
 */
export function birthFactor(ctx: GalaxyStructureContext, birthRadius: number, x: number, y: number): number {
  const p = ctx.params, q = p.quenchRadius ?? 0, radius = Math.hypot(x, y);
  const hot = smoothstep01(0, .18, p.bulge) * (1 - smoothstep01(0, .4, p.nuclearRing ?? 0));
  const quench = 1 - smoothstep01(0, .22, q) * (1 - 1 / (1 + Math.exp(-(birthRadius - q) / .16)));
  return (1 - .5 * hot * (1 - smoothstep01(.65, 1.6, radius / Math.max(.06, p.bulgeSize)))) * quench * barShear(ctx, radius);
}

/** Strong shear inhibits new associations along the bar shaft. */
function barShear(ctx: GalaxyStructureContext, radius: number): number {
  const p = ctx.params;
  return 1 - .86 * smoothstep01(.3, 1, p.bar) * (1 - smoothstep01(.35, .95, radius / Math.max(.25, p.barLen))) * (1 - ctx.wEllip);
}

/** King concentrations log10(r_t / r_c): loose associations, young massive clusters, globulars. */
const C_ASSOCIATION = 0.5, C_YOUNG = 1.0, C_GLOBULAR = 1.5;

let obScratchCap = 0;
let obF32 = new Float32Array(0);
const OB_STRIDE = 17;

function ensureObScratch(n: number): Float32Array {
  if (n > obScratchCap) {
    obScratchCap = Math.max(n, 4096);
    obF32 = new Float32Array(obScratchCap * OB_STRIDE);
  }
  return obF32;
}

export interface ObRootDonorId {
  readonly family: 'ob-root';
  /** Caller-owned revision of a canonical physical scene, independent of camera and LOD. */
  readonly sceneRevision: string;
  readonly modelSeed: number;
  readonly candidateIndex: number;
  readonly generation?: number;
}

export interface ObRootDonor {
  readonly id: ObRootDonorId;
  /** Macro record slot in this generation, for a local join only. */
  readonly macroIndex: number;
  readonly positionHr: readonly [number, number, number];
  /** How far its own motion has taken it from the cloud it formed in, scene units; both have gone round the disc since. */
  readonly movedHr: readonly [number, number, number];
  /** SSP population age in log10(year) at this scene snapshot, before binary16 packing. */
  readonly logAgeYr: number;
  readonly logZSolar: number;
  readonly luminosity1e6LsunR: number;
  /** Stars formed by this complex, Msun: its share of the galaxy's star formation over one 72 Myr cycle. */
  readonly birthMsun: number;
  /** Time since birth, Myr, without the SSP's 1 Myr offset. */
  readonly ageMyr: number;
}

export interface ObRootDonorCapture {
  readonly sceneRevision: string;
  readonly records: ObRootDonor[];
}

export interface StarClusterBudgets {
  nAgnMax: number;
  agnLum1e6LsunR: number;
  agnStrength: number;
  nGcMax: number;
  gcLum1e6LsunR: number;
  gcStrength: number;
  nObMax: number;
  obLum1e6LsunR: number;
  sfActivity: number;
  exactBudgetMode?: boolean;
}

/**
 * Subsystem 3: Decoupled, Zero-Cliff, Rank-Gated Star Clusters & AGN:
 * 1. AGN Nuclear Point Source + Bipolar Ionization Outflow Bicones (`ID_BASE = 20000`, active on mergers too!).
 * 2. Calibrated Bimodal Globular Cluster Swarm (`ID_BASE = 30000`, smooth `gcSwarm` from `0.00` exact zero!).
 * 3. Young Sapphire-Blue OB Associations & Super-Star Clusters (`ID_BASE = 40000`, smooth `sfActivity` from `0.00`,
 *    age-coupled downstream Roberts/Egusa spiral drift, orthogonal x2 nuclear SSC ring + bar-tip ansae,
 *    Polar-Ring OB wave, and Cen A warped minor-axis blue OB strings!).
 * Registers GC (`kind = 0`) and OB (`kind = 1`) anchors in `ctx.anchors` for camera targeting and nebular placement. ClusterFrame owns member resolution.
 */
export function emitStarClustersSubsystem(
  writer: SplatBufferWriter,
  ctx: GalaxyStructureContext,
  budgets: StarClusterBudgets,
  donorCapture?: ObRootDonorCapture,
): void {
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') return;
  const seed = p.seed >>> 0;
  const chi = ctx.winding;
  const exact = Boolean(budgets.exactBudgetMode);

  // =========================================================================
  // 1. Independent Rank-Gated AGN Nucleus + Bipolar Ionization Bicone (ID 20000+)
  // =========================================================================
  const agnStr = Math.min(Math.max(budgets.agnStrength, 0.0), 1.0);
  if (budgets.nAgnMax > 0 && budgets.agnLum1e6LsunR > 1e-9 && (exact || agnStr > 1e-4)) {
    const agnCenter = [0, 0, 0];
    const nConeMax = Math.max(0, budgets.nAgnMax - 1);
    const gAgn = exact ? 1.0 : Math.pow(agnStr, 0.65);
    const nConeEff = gAgn * nConeMax;
    const nConeActive = exact ? nConeMax : Math.min(nConeMax, Math.ceil(nConeEff));

    writer.emit({
      x: agnCenter[0]!,
      y: agnCenter[1]!,
      z: agnCenter[2]!,
      sx: 0.008,
      sy: 0.008,
      sz: 0.008,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      lum1e6Lsun: budgets.agnLum1e6LsunR * 0.56,
      u0: 6.3,
      u1: 0.15,
      tauV0: 0,
      microDetail: 0,
      dustOrNeb: 0, // The narrow-line region is deposited separately.
      clsId: 2,
      component: SplatComponent.BULGE,
      archetype: SplatArchetype.POINT_STAR,
      seedId: 99000,
    });

    if (nConeActive > 0 && nConeMax > 0) {
      const halfConeRad = (Math.min(Math.max(p.agnConeDeg ?? 32, 12), 68) * Math.PI) / 180;
      let wActiveCone = 0.0;
      for (let k = 0; k < nConeActive; k++) {
        const entrance = exact ? 1.0 : Math.min(Math.max(nConeEff - k, 0.0), 1.0);
        const h =
          (0.08 + 1.35 * Math.pow(randF32(seed, STREAM_PHOTO_KNOTS, 20000 + k, 0), 0.85)) *
          (0.35 + 0.65 * Math.pow(agnStr, 0.5));
        wActiveCone += entrance * Math.exp(-0.55 * h);
      }
      const coneTotLum = budgets.agnLum1e6LsunR * 0.44;
      for (let k = 0; k < nConeActive; k++) {
        const id = 20000 + k;
        const entrance = exact ? 1.0 : Math.min(Math.max(nConeEff - k, 0.0), 1.0);
        const signZ = k % 2 === 0 ? 1 : -1;
        const h =
          (0.08 + 1.35 * Math.pow(randF32(seed, STREAM_PHOTO_KNOTS, id, 0), 0.85)) *
          (0.35 + 0.65 * Math.pow(agnStr, 0.5));
        const rCone =
          h * Math.tan(halfConeRad) * Math.sqrt(randF32(seed, STREAM_PHOTO_KNOTS, id, 1));
        const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_KNOTS, id, 2);
        const lx = rCone * Math.cos(phi);
        const ly = rCone * Math.sin(phi);
        const lz = signZ * h;
        const q = quatFromTangentAndNormal(lx, ly, lz, 1, 0, 0);
        const lumK =
          entrance * ((coneTotLum * Math.exp(-0.55 * h)) / Math.max(wActiveCone, 1e-8));
        if (lumK <= 1e-9) continue;

        writer.emit({
          x: agnCenter[0]! + lx,
          y: agnCenter[1]! + ly,
          z: agnCenter[2]! + lz,
          sx: 0.12 + 0.07 * h,
          sy: 0.048 + 0.036 * h,
          sz: 0.048 + 0.036 * h,
          qx: q[0],
          qy: q[1],
          qz: q[2],
          qw: q[3],
          lum1e6Lsun: lumK,
          u0: 6.38,
          u1: 0.1,
          tauV0: 0,
          microDetail: 1.15,
          dustOrNeb: 0.88,
          clsId: 2,
          component: SplatComponent.HALO,
          archetype: SplatArchetype.AGN_OUTFLOW,
          seedId: 99100 + k,
        });
      }
    }
  }

  // =========================================================================
  // 2. Independent Rank-Gated Bimodal GCLF Globular Clusters (ID 30000+)
  //    gcSwarm = 0.00 -> exact 0 GCs! Smooth C1 ramp through [0.00 .. 1.00]!
  // =========================================================================
  const gcStr = Math.min(Math.max(budgets.gcStrength, 0.0), 1.2);
  if (budgets.nGcMax > 0 && budgets.gcLum1e6LsunR > 1e-9 && (exact || gcStr > 1e-4)) {
    const gGc = exact ? 1.0 : Math.pow(Math.min(gcStr, 1.0), 0.72);
    const nGcEff = gGc * budgets.nGcMax;
    const nGcActive = exact ? budgets.nGcMax : Math.min(budgets.nGcMax, Math.ceil(nGcEff));

    if (nGcActive > 0) {
      const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
      const isProlate = Boolean(p.prolate);
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      const rScale =
        Math.max(p.bulgeSize * (1.0 + 0.38 * ctx.wEllip), 0.08) * (1.0 + 0.35 * Math.min(gcStr, 1.0));

      let gcWActiveSum = 0.0;
      const gcRecs = new Float32Array(nGcActive * 6);

      for (let i = 0; i < nGcActive; i++) {
        const id = 30000 + i;
        const gMag = boxMullerF32(
          randF32(seed, STREAM_PHOTO_KNOTS, id, 3),
          randF32(seed, STREAM_PHOTO_KNOTS, id, 4),
        );
        const wGclf = Math.pow(10.0, Math.min(Math.max(0.38 * gMag, -0.85), 0.95));
        const entrance = exact ? 1.0 : Math.min(Math.max(nGcEff - i, 0.0), 1.0);
        gcWActiveSum += entrance * wGclf;

        const uR = randF32(seed, STREAM_PHOTO_KNOTS, id, 0);
        const uCos = 2 * randF32(seed, STREAM_PHOTO_KNOTS, id, 1) - 1;
        const phi = 2 * Math.PI * randF32(seed, STREAM_PHOTO_KNOTS, id, 2);
        const uColor = randF32(seed, STREAM_PHOTO_KNOTS, id, 5);

        const r3 = rScale * (0.16 + 3.4 * Math.pow(uR, 1.18));
        const sinTh = Math.sqrt(Math.max(1 - uCos * uCos, 0));
        const lx = r3 * sinTh * Math.cos(phi);
        const ly = r3 * sinTh * Math.sin(phi) * (isProlate ? qFlat : 0.92);
        const lz = r3 * uCos * (isProlate ? qFlat * 0.96 : 0.52 + 0.48 * qFlat);

        let wx = cB * lx - sB * ly;
        let wy = sB * lx + cB * ly;
        let wz = lz;

        const isRedGc = uColor < 0.62 * Math.exp(-r3 / Math.max(1.8 * rScale, 0.15));
        const sz = 0.0018 + 0.0022 * Math.min(Math.sqrt(wGclf) * 0.4, 1.0);
        const o = i * 6;
        gcRecs[o + 0] = wx;
        gcRecs[o + 1] = wy;
        gcRecs[o + 2] = wz;
        gcRecs[o + 3] = sz;
        gcRecs[o + 4] = isRedGc ? -0.32 : -1.35;
        gcRecs[o + 5] = wGclf;
      }

      const denomGc = Math.max(gcWActiveSum, 1e-12);
      for (let i = 0; i < nGcActive; i++) {
        const o = i * 6;
        const entrance = exact ? 1.0 : Math.min(Math.max(nGcEff - i, 0.0), 1.0);
        const lum = entrance * ((budgets.gcLum1e6LsunR * (gcRecs[o + 5] ?? 1)) / denomGc);
        if (lum <= 1e-9) continue;

        const wx = gcRecs[o + 0] ?? 0;
        const wy = gcRecs[o + 1] ?? 0;
        const wz = gcRecs[o + 2] ?? 0;
        const sz = gcRecs[o + 3] ?? 0.0025;
        const logZ = gcRecs[o + 4] ?? -1.2;

        // Register Globular Cluster anchor (`kind = 0`) for King/Plummer RGB + BHB + Blue Straggler resolution on zoom!
        if (ctx.anchors.length < 1600 && entrance > 0.35) {
          ctx.anchors.push({
            x: wx,
            y: wy,
            z: wz,
            radius: sz * 4.2,
            lum1e6Lsun: lum,
            logAge: 10.06,
            logZ,
            kind: 0,
          });
        }

        writer.volumeCell({
          x: wx,
          y: wy,
          z: wz,
          sx: sz,
          sy: sz,
          sz,
          qx: 0,
          qy: 0,
          qz: 0,
          qw: 1,
          lum1e6Lsun: lum,
          u0: 10.06,
          u1: logZ,
          tauV0: 0,
          // King concentration of the unresolved remainder.
          microDetail: C_GLOBULAR,
          dustOrNeb: 0,
          clsId: 0,
          component: SplatComponent.HALO,
          archetype: VolumeKind.CLUSTER,
          seedId: 70000 + i,
        });
      }
    }
  }

  // =========================================================================
  // 3. Independent Rank-Gated Young Sapphire-Blue OB Associations & SSCs (ID 40000+)
  //    sfActivity = 0.00 -> exact 0 OB clusters! Smooth C1 emergence with zero 0.04 / 0.14 cliff!
  // =========================================================================
  const sfStr = Math.min(Math.max(budgets.sfActivity, 0.0), 1.0);
  if (budgets.nObMax > 0 && budgets.obLum1e6LsunR > 1e-9 && (exact || sfStr > 1e-4)) {
    const gOb = 1;
    const nObEff = gOb * budgets.nObMax;
    const nObActive = exact ? budgets.nObMax : Math.min(budgets.nObMax, Math.ceil(nObEff));
    if (nObActive <= 0) return;

    const qRad = p.quenchRadius ?? 0;
    const qAct = smoothstep01(0.0, 0.22, qRad);
    const evalQuench = (rCur: number): number => {
      const sig = 1.0 / (1.0 + Math.exp(-(rCur - qRad) / 0.16));
      return 1.0 - qAct * (1.0 - sig);
    };

    const coll = Math.min(Math.max(p.collisionalRing ?? 0, 0), 1.0);
    const ram = Math.min(Math.max(p.ramPressure ?? 0, 0), 1.0);
    const polar = Math.min(Math.max(p.polarRing ?? 0, 0), 1.0);
    const sep = p.mergerSep ?? 0;
    const sepStr = smoothstep01(0.0, 0.45, sep);
    const wEllDusty = ctx.wEllip * smoothstep01(0.25, 0.65, p.dust) * (1.0 - smoothstep01(0.0, 0.35, polar));


    // Follow the camera ruler, including an explicit observation scale.
    const pcPerUnit = 1000 * (p.kpcPerUnit ?? (ctx.gas ? ctx.units.kpcPerUnit : galaxyScale(p)));
    const scratch = ensureObScratch(budgets.nObMax);
    let wMaxSum = 0.0;
    // Relative birth masses of all slots, dead or alive: their sum is what one cycle of star formation makes.
    const births: number[] = [];
    let birthSum = 0;
    // The gas sets it; the slider only hides young stars near 0, as in hii-nebulae.ts.
    const cycleMsun = ctx.gas?.tables ? ctx.gas.tables.mH2 / ctx.gas.tables.depletion * smoothstep01(0, .05, sfStr) * ASSOCIATION_LIFE * 1e6 : 0;

    // Places are drawn in a disc of fixed thickness and carried to this one, so that they never jump (place-disc.ts).
    const placed = placeContext(ctx), dust = ctx.gas && typeof ctx.gas.sigma === 'function' ? sceneDust(placed) : undefined;
    for (let i = 0; i < budgets.nObMax; i++) {
      const id = 40000 + i;
      const u0 = randF32(seed, STREAM_PHOTO_KNOTS, id, 0);
      const u1 = randF32(seed, STREAM_PHOTO_KNOTS, id, 1);
      const u2 = randF32(seed, STREAM_PHOTO_KNOTS, id, 2);
      const g1 = boxMullerF32(
        randF32(seed, STREAM_PHOTO_KNOTS, id, 3),
        randF32(seed, STREAM_PHOTO_KNOTS, id, 4),
      );
      const g2 = boxMullerF32(
        randF32(seed, STREAM_PHOTO_KNOTS, id, 5),
        randF32(seed, STREAM_PHOTO_KNOTS, id, 6),
      );
      const g3 = boxMullerF32(
        randF32(seed, STREAM_PHOTO_KNOTS, id, 7),
        randF32(seed, STREAM_PHOTO_KNOTS, id, 8),
      );
      const uRole = randF32(seed, STREAM_PHOTO_KNOTS, id, 9);

      let x = 0;
      let y = 0;
      let z = 0;
      let w = 1.0;
      let logZ = 0.0;
      let obTang = 2.0 * Math.PI * u1;
      let moved = [0, 0, 0];

      const clock = associationClock(seed, i, p.stellarTimeMyr ?? 0);
      // Inverse CDF for dN/dM proportional to M^-2 over two decades.
      const mass = 1 / (1 - .99 * clouds.random(seed, i, 11));
      if (ctx.gas && typeof ctx.gas.sigma === 'function') {
        const gas = ctx.gas;
        const site = sites.molecularSite?.(gas, i, seed);
        const hub = sampleSfComplexHub(ctx, u1);
        const radius = site ? site.r / gas.kpcPerUnit : hub?.rShock ?? .1 + 2 * u1;
        const phi = site?.phi ?? hub?.phiShock ?? u0 * 2 * Math.PI;
        const r = radius * gas.kpcPerUnit;
        const kin = evalSpiralKinematics(ctx, radius);
        // A cloud goes round the disc with its stars, so both leave the arm's lane together from birth on, downstream. They
        // stand in a dense clump of the gas where they are now. Only the stars' own motion parts them, once the cloud is
        // being cleared (Corbelli+2017, M33).
        const free = freeMyr(clock.ageMyr), downstream = phi + kin.driftPerUnitTime * (clock.ageMyr / 20);
        const born = carried(placed, ctx, birthplace(placed.gas!, dust!, i, clock.generation, r, downstream));
        const dispersion = (.007 + .014 * clouds.random(seed, i, 15)) * free / gas.kpcPerUnit;
        moved = [g1 * dispersion, g2 * dispersion, g3 * dispersion * .32];
        x = born[0] + moved[0]!;
        y = born[1] + moved[1]!;
        z = born[2] + moved[2]!;
        // Every site stands for the same molecular mass, and stars form in proportion to it (one depletion time), as the
        // gas maps' young light does. The bar's shear is applied below, for every host.
        w = birthFactor(ctx, radius, x, y) / barShear(ctx, Math.hypot(x, y));
        logZ = oh12(gas.tables.profiles, r) - 8.69;
        obTang = downstream + chi * (Math.PI / 2 - Math.atan(ctx.tanPitch));
      } else if (wEllDusty > 1e-3 && uRole < wEllDusty) {
        // Centaurus A (NGC 5128) Warped Minor-Axis Young Blue OB Cluster Strings!
        const rEff = Math.max(p.bulgeSize * (1.0 + 0.42 * ctx.wEllip), 0.08);
        const r = rEff * (0.36 + 1.18 * Math.pow(u1, 0.78));
        const phi = 2.0 * Math.PI * u2;
        const wAmp = 0.18 + 0.42 * (p.warpStrength ?? 0.35);
        const warpTilt = wAmp * Math.pow(r / rEff, 1.38) * Math.sin(phi - 0.42);
        const lx = r * Math.cos(phi);
        const ly = r * Math.sin(phi);
        const lz = warpTilt * rEff + g2 * 0.022 * rEff;
        const laneTilt = p.prolate ? 1.34 : 1.24 + 0.18 * Math.min(p.warpStrength ?? 0.35, 1.0);
        const ct = Math.cos(laneTilt);
        const st = Math.sin(laneTilt);
        x = lx;
        y = ct * ly - st * lz;
        z = st * ly + ct * lz;
        w = (0.55 + 1.8 * Math.pow(u0, 2.5)) * evalQuench(r);
        logZ = -0.12;
      } else {
        const collShare = 0.65 * coll;
        const ramShare = 0.45 * ram;
        const sepShare = 0.44 * sepStr;
        const polarMult = ctx.armsEff === 0 ? 0.88 : 0.48;
        const polarShare = polarMult * polar;
        const barShare = 0.16 * smoothstep01(0.45, 0.85, p.bar) * (1.0 - ctx.wEllip);

        let cursor = collShare;
        if (collShare > 1e-4 && uRole < cursor) {
          // Off-centre eccentric Cartwheel Expanding Shock Age Stratification (`cxRim = +0.24, cyRim = -0.09, qRim = 0.85, paRim = 0.34`):
          // youngest OB right at beaded outer shock rim (`r = 2.34`), older post-shock B/A clusters trailing inward!
          const cxRim = 0.24;
          const cyRim = -0.09;
          const rRimBase = 2.34;
          const qRim = 0.85;
          const paRim = 0.34;
          const cPa = Math.cos(paRim);
          const sPa = Math.sin(paRim);
          const beadIdx = i % 18;
          const beadCenter = ((beadIdx + 0.5) / 18.0) * 2.0 * Math.PI + 0.09 * Math.sin(beadIdx * 2.7 + seed);
          const phi = u0 < 0.72 ? beadCenter + g1 * 0.058 : 2.0 * Math.PI * u1;
          const drBehind = 0.38 * Math.pow(u2, 1.55);
          const rLoc = rRimBase - drBehind + g2 * 0.022 + 0.04 * Math.sin(3.0 * phi + 1.1);
          const lx = rLoc * Math.cos(phi);
          const ly = rLoc * qRim * Math.sin(phi);
          x = cxRim + cPa * lx - sPa * ly;
          y = cyRim + sPa * lx + cPa * ly;
          z = g3 * 0.018;
          const crescent = 1.0 + 0.36 * Math.cos(phi - 0.55);
          w = (1.85 - 0.85 * (drBehind / 0.38)) * crescent * evalQuench(rLoc);
          logZ = -0.25;
        } else if (ramShare > 1e-4 && uRole < (cursor += ramShare)) {
          const cRam = Math.cos(ctx.ramAngleRad);
          const sRam = Math.sin(ctx.ramAngleRad);
          const tentId = i % 6;
          const latBase = ((tentId - 2.5) / 2.5) * 0.92;
          const dist = 0.55 + 3.75 * Math.pow(u1, 0.9);
          const lat =
            latBase * (1 + 0.14 * dist) + 0.11 * Math.sin(dist * 2.6 + tentId * 1.7) + g1 * 0.048;
          x = cRam * dist - sRam * lat;
          y = sRam * dist + cRam * lat;
          z = -0.14 * dist + g2 * 0.035;
          w = 1.28 * Math.exp(-0.18 * dist);
        } else if (sepShare > 1e-4 && uRole < (cursor += sepShare)) {
          const sepSafe = Math.max(sep, 0.35);
          const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
          const cx = sepSafe * Math.cos(mAng);
          const cy = sepSafe * Math.sin(mAng);
          const cz = sepSafe * 0.16 * Math.sin(mAng * 1.5);
          const t = u1 < 0.6 ? 0.25 + 0.5 * u2 : 0.85 + 0.3 * u2;
          const bow = 0.2 * sepSafe * Math.sin(Math.PI * Math.min(t, 1.0));
          x = t * cx - Math.sin(mAng) * bow + g1 * 0.20;
          y = t * cy + Math.cos(mAng) * bow + g2 * 0.20;
          z = t * cz + g3 * 0.07;
          w = 1.95;
        } else if (polarShare > 1e-4 && uRole < (cursor += polarShare)) {
          // Polar-Ring 2-Arm Sapphire OB Clusters (NGC 4650A — fixes missing polarRing OB branch!)
          const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
          const ct = Math.cos(tilt);
          const st = Math.sin(tilt);
          const r = 1.48 + 0.84 * u2 + g1 * 0.045;
          const armP = (i % 2) * Math.PI + 3.2 * Math.log(Math.max(r / 1.5, 0.2));
          const phi = u1 < 0.70 ? armP + g2 * 0.18 : 2 * Math.PI * u1;
          const ly = r * Math.sin(phi);
          const lz = 0.06 * (r - 1.5) * Math.sin(phi) + g3 * 0.024;
          x = r * Math.cos(phi);
          y = ct * ly - st * lz;
          z = st * ly + ct * lz;
          w = 1.35;
          logZ = -0.35;
        } else if (!exact && uRole > .84) {
          // Clumpy x2 ILR Nuclear SSC Ring (35%), Inner Bar-Lane Young/Intermediate Clusters (25%), and Bar-Tip Ansae (40%)!
          const bLen = Math.max(p.barLen, 0.25);
          const cB = Math.cos(ctx.barAngleRad);
          const sB = Math.sin(ctx.barAngleRad);
          const aX2 = ctx.rings?.x2 ?? 0.22 * bLen;
          const bX2 = 0.80 * aX2;
          if (u1 < 0.35) {
            const th = 2.0 * Math.PI * u2;
            const lx = (bX2 + g1 * 0.030 * bLen) * Math.cos(th);
            const ly = (aX2 + g2 * 0.030 * bLen) * Math.sin(th);
            x = cB * lx - sB * ly;
            y = sB * lx + cB * ly;
            z = g3 * 0.016;
            const ringClump = 0.65 + 0.55 * Math.pow(0.5 + 0.5 * Math.cos(3.0 * th + 1.1), 2);
            w = 1.15 * ringClump * evalQuench(Math.hypot(x, y));
            logZ = 0.12;
          } else if (u1 < 0.60) {
            const sideSign = i % 2 === 0 ? 1 : -1;
            const uBar = 0.22 + 0.66 * u2;
            const lx = sideSign * bLen * uBar + g1 * 0.060;
            const ly = chi * sideSign * (0.090 * bLen + barHook(uBar) * bLen * 0.65) + g2 * 0.055;
            x = cB * lx - sB * ly;
            y = sB * lx + cB * ly;
            z = g3 * 0.018;
            w = 0.68 * evalQuench(Math.hypot(x, y));
          } else {
            const tipSign = i % 2 === 0 ? 1 : -1;
            const uTip = 0.78 + 0.24 * u2;
            const lx = tipSign * bLen * uTip + g1 * 0.068;
            const ly = chi * tipSign * barHook(Math.min(uTip, 1.0)) * bLen + g2 * 0.068;
            x = cB * lx - sB * ly;
            y = sB * lx + cB * ly;
            z = g3 * 0.018;
            w = 1.25 * evalQuench(Math.hypot(x, y));
          }
          w *= barShare / .16;
        } else if (ctx.sfComplexes.length) {
          const hub = sampleSfComplexHub(ctx, u1)!;
          const r = hub.rShock;
          const kin = evalSpiralKinematics(ctx, r);
          const dt = clock.ageMyr;
          const phi = hub.phiShock + kin.driftPerUnitTime * dt / 20;
          const spread = hub.radius + .0016 * dt;
          x = r * Math.cos(phi) + g1 * spread;
          y = r * Math.sin(phi) + g3 * spread;
          z = evalYoungMidplaneZ(ctx, r, phi) + g2 * (.016 + .0004 * dt);
          w = hub.massWeight * evalQuench(r);
          obTang = hub.tangentAngle;
          logZ = Math.max(-1.3, .08 - .11 * r);
        } else {
          const r = 0.15 + 2.4 * Math.sqrt(u1);
          const phi = 2 * Math.PI * u2;
          x = r * Math.cos(phi) + 0.28 * (p.lopsidedM1 ?? 0);
          y = r * Math.sin(phi);
          z = evalYoungMidplaneZ(ctx, r, phi) + g2 * 0.035;
          w = (0.5 + 2.2 * Math.pow(u0, 2.4)) * evalQuench(r);
          logZ = -0.15 - 0.80 * (1.0 - smoothstep01(0.02, 0.18, p.bulge)) * (ctx.armsEff === 0 ? 1 : 0);
        }
      }

      const age = 6 + Math.log10(1 + clock.ageMyr);
      const radius = Math.hypot(x, y);
      w *= barShear(ctx, radius);
      // Hosts without gas maps draw sites past their stars; the maps' own H2 profile already ends the disc.
      const edge = ctx.gas ? 0 : smoothstep01(1.05, 2.35, radius);
      // Stars formed by this slot (relative), and the light of those drawn in the association at this age.
      const birth = w * mass * (1 - .94 * edge * (1 - Math.max(coll, ram, polar, sepStr)));
      birthSum += birth;
      births.push(birth);
      w = birth * youngPlace(clock.ageMyr).association * lightPerFormed(clock.ageMyr);
      // Sample both compact LEGUS clusters and expanding loose associations
      // in the existing pool. Radii are in pc, converted to Gaussian sigma.
      const re = i % 5 === 0 ? 3 * (mass / 4) ** .22 * Math.exp(.35 * g3)
        : 8 * 2 ** (3 * u0) + 1.5 * clock.ageMyr;
      const sz = re / (1.177 * pcPerUnit);

      if (i < nObActive) {
        const entrance = exact ? 1.0 : Math.min(Math.max(nObEff - i, 0.0), 1.0);
        wMaxSum += entrance * w;
        const o = i * OB_STRIDE;
        const qOb = quatFromTangentAndNormal(Math.cos(obTang), Math.sin(obTang), 0);
        const aspectOb = 1.06 + 0.36 * randF32(seed, STREAM_PHOTO_KNOTS, id, 13);
        scratch[o + 0] = x;
        scratch[o + 1] = y;
        scratch[o + 2] = z;
        scratch[o + 3] = sz;
        scratch[o + 4] = w;
        scratch[o + 5] = age;
        scratch[o + 6] = logZ;
        scratch[o + 7] = id;
        scratch[o + 8] = aspectOb;
        scratch[o + 9] = qOb[0];
        scratch[o + 10] = qOb[1];
        scratch[o + 11] = qOb[2];
        scratch[o + 12] = qOb[3];
        scratch[o + 13] = i % 5 === 0 ? C_YOUNG : C_ASSOCIATION;
        scratch.set(moved, o + 14);
      }
    }

    const denomOb = Math.max(wMaxSum, 1e-12);
    for (let i = 0; i < nObActive; i++) {
      const o = i * OB_STRIDE;
      const entrance = exact ? 1.0 : Math.min(Math.max(nObEff - i, 0.0), 1.0);
      const lum = entrance * ((budgets.obLum1e6LsunR * (scratch[o + 4] ?? 1)) / denomOb);
      // Keep fading donors through the writer’s faint floor across scale edits.
      if (!exact && lum <= 0) continue;

      const rx = scratch[o + 0] ?? 0;
      const ry = scratch[o + 1] ?? 0;
      const rz = scratch[o + 2] ?? 0;
      const rSz = scratch[o + 3]!;
      const rAge = scratch[o + 5] ?? 6.8;
      const rLogZ = scratch[o + 6] ?? 0.0;

      const macroIndex = writer.volumeCell({
        x: rx,
        y: ry,
        z: rz,
        sx: rSz * scratch[o + 8]!,
        sy: rSz,
        sz: Math.min(rSz * 0.96, 0.025),
        qx: scratch[o + 9]!,
        qy: scratch[o + 10]!,
        qz: scratch[o + 11]!,
        qw: scratch[o + 12]!,
        lum1e6Lsun: lum,
        u0: rAge,
        u1: rLogZ,
        tauV0: 0,
        // King concentration of the unresolved remainder.
        microDetail: scratch[o + 13]!,
        // Gas hosts already assign the entire recombination budget to H II and DIG.
        dustOrNeb: ctx.gas ? 0 : .16 * (1 - smoothstep01(6.55, 6.95, rAge)),
        clsId: 1,
        component: SplatComponent.CLUMP,
        archetype: VolumeKind.CLUSTER,
        seedId: 80000 + i,
      });
      // Keep the spatial anchor even if the macro writer is full.
      if (ctx.anchors.length < 1600 && entrance > 0.35) {
        ctx.anchors.push({
          x: rx,
          y: ry,
          z: rz,
          radius: rSz * 6.5,
          lum1e6Lsun: lum,
          logAge: rAge,
          logZ: rLogZ,
          kind: 1,
          ...(macroIndex >= 0 ? { macroRootSlot: macroIndex } : {}),
        });
      }
      if (donorCapture && macroIndex >= 0) {
        donorCapture.records.push({
          id: { family: 'ob-root', sceneRevision: donorCapture.sceneRevision, modelSeed: seed, candidateIndex: i,
            generation: associationClock(seed, i, p.stellarTimeMyr ?? 0).generation },
          macroIndex,
          positionHr: [rx, ry, rz],
          movedHr: [scratch[o + 14]!, scratch[o + 15]!, scratch[o + 16]!],
          logAgeYr: rAge,
          logZSolar: rLogZ,
          luminosity1e6LsunR: lum,
          birthMsun: birthSum > 0 ? cycleMsun * births[i]! / birthSum : 0,
          ageMyr: associationClock(seed, i, p.stellarTimeMyr ?? 0).ageMyr,
        });
      }
    }

  }
}
