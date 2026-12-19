import { columnArea } from '../physics/dust-budget';
import { solarLayer } from '../physics/dust/density';
import { emitGasFieldDust } from './gas-dust';
import { params as priors } from '../physics/data/params';
export { columnArea } from '../physics/dust-budget';
import { randF32 } from '../../rosse-core/rng';
import { STREAM_PHOTO_DUST, STREAM_PHOTO_VARIATION } from '../../rosse-core/streams';
import { SplatArchetype, SplatComponent } from '../types';
import {
  barDustSpine,
  barTipRadius,
  boxMullerF32,
  evalArmBranchAngleAtR,
  evalBarSweptGap,
  evalYoungMidplaneZ,
  evalFlocculentResponse,
  evalSpiralKinematics,
  evalSpurPoint,
  quatFromTangentAndNormal,
  smoothstep01,
  spiralArmAngleAtR,
  type GalaxyStructureContext,
} from './galaxy-field';
import type { SplatBufferWriter } from './writer';

function wrapAnglePi(a: number): number {
  return ((((a + Math.PI) % (2.0 * Math.PI)) + 2.0 * Math.PI) % (2.0 * Math.PI)) - Math.PI;
}

// Reusable zero-allocation SoA scratch columns for 60+ FPS live slider scrubbing
let dustScratchCap = 0;
let dustF32 = new Float32Array(0);
const DUST_STRIDE = 17;

function ensureDustScratch(n: number): Float32Array {
  if (n > dustScratchCap) {
    dustScratchCap = Math.max(n, 8192);
    dustF32 = new Float32Array(dustScratchCap * DUST_STRIDE);
  }
  return dustF32;
}

// A dyadic lognormal cascade. Before tempering, each halving multiplies the second moment by
// 2^(3-D₂), targeting correlation dimension 2.3 within the cold gas. Nearby
// centres share the coarse fluctuations. Normalising the interpolation variance
// avoids a lattice of artificially quiet cell interiors.
function gmcColumn(seed: number, x: number, y: number, z: number): number {
  const variance = (3 - 2.3) * Math.LN2;
  let logColumn = 0;
  for (let level = 0; level < 3; level++) {
    const frequency = 4 * 2 ** level;
    const px = x * frequency;
    const py = y * frequency;
    const pz = z * frequency;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const iz = Math.floor(pz);
    let sum = 0;
    let norm = 0;
    for (let corner = 0; corner < 8; corner++) {
      const dx = corner & 1;
      const dy = (corner >> 1) & 1;
      const dz = corner >> 2;
      const w =
        (1 - Math.abs(px - ix - dx)) * (1 - Math.abs(py - iy - dy)) * (1 - Math.abs(pz - iz - dz));
      // Pack signed cell coordinates before hashing to avoid mirrored
      // neighbours colliding across the disc centre.
      const key = ((ix + dx) & 1023) | (((iy + dy) & 1023) << 10) | (((iz + dz) & 1023) << 20);
      const gaussian = boxMullerF32(
        randF32(seed, STREAM_PHOTO_DUST, key, 12 + 2 * level),
        randF32(seed, STREAM_PHOTO_DUST, key, 13 + 2 * level),
      );
      sum += w * gaussian;
      norm += w * w;
    }
    logColumn += Math.sqrt(variance / norm) * sum - variance / 2;
  }
  return Math.exp(0.18 * logColumn);
}

/**
 * Subsystem 4: Anisotropic Curdled/Filamentary Molecular Dust Clouds (`ARCHETYPE_FRACTAL_DUST`).
 * - Smooth rank-gated emergence from `dust = 0.00` (zero deadzone, zero reshuffle!).
 * - Compact arm-hugging curved cloudlets (no straight tangential broomsticks sticking out of spiral arms!).
 * - Roberts (1969) Mach-gated inner-concave dust shock + Kim & Ostriker sheared feathers + Swing-Amplified flocculent dust.
 * - Athanassoula (1992) curved bar shocks wrapping tangentially onto the orthogonal x2 ILR starburst ring.
 * - Cold GMC layer + smooth `knots`-scaled magnetized Parker arches & chimneys (budget hand-set, unverified).
 * - Centaurus A orthogonal (~78 deg minor-axis) folded S-warped dust ring, Cartwheel MIRI spokes, & Jellyfish bow-shock/wake.
 */
export function emitFractalDustSubsystem(
  writer: SplatBufferWriter,
  ctx: GalaxyStructureContext,
  nMaxPool: number,
  absorbedBolLum1e6Lsun: number,
  exactBudgetMode = false,
): number {
  const p = ctx.params;
  const dustStr = Math.min(Math.max(p.dust, 0.0), 1.6);
  if (
    nMaxPool <= 0 ||
    dustStr <= 1e-4 ||
    p.subjectMode === 'star' ||
    p.subjectMode === 'artefact'
  ) {
    return 0;
  }

  const seed = p.seed >>> 0;
  const chi = ctx.winding;
  // Continuous active fraction: exactBudgetMode emits all nMaxPool (for small unit-test budgets);
  // interactive tiers rank-fade cloudlets in smoothly from dust = 0.00 -> 0.25 with permanent RNG IDs!
  const gActivate = exactBudgetMode ? 1.0 : Math.pow(Math.min(dustStr / 0.22, 1.0), 0.55);
  const nEff = gActivate * nMaxPool;
  const nActive = exactBudgetMode || ctx.gas ? nMaxPool : Math.min(nMaxPool, Math.ceil(nEff));
  if (nActive <= 0) return 0;

  // Compact nuclear structures retain their confinement. The old disc widths
  // below also set the reference column budget before redistribution.
  const hzDust = Math.max(p.thick * 0.24, 0.009);
  const hzColdGmc = Math.max(p.thick * 0.14, 0.0075);
  const coldHeight = 0.35 * Math.max(p.thick * 0.68, 0.015);
  // The outer warp lifts isolated clouds clear of the lane. Taper the
  // molecular component from the warp onset and redistribute its mass
  // through the existing disc budget, leaving the stellar warp intact.
  const warpTaper = 0.99 * smoothstep01(0.02, 0.35, p.warpStrength ?? 0);
  const densScale = Math.pow(Math.max(nMaxPool, 128) / 4000, -0.22);
  const tauScale = Math.pow(Math.max(nMaxPool, 128) / 4000, -0.56);

  const wEll = ctx.wEllip * (1.0 - smoothstep01(0.0, 0.35, p.polarRing ?? 0));

  /**
   * C1 Athanassoula (1992) leading-edge bar shock spine wrapping tangentially onto
   * the orthogonal x2 ILR nuclear ring (q_x2 = 0.76) at s -> 0
   * and curling into the inner-concave spiral arm shock (+chi) at s -> 1!
   */
  const scratch = ensureDustScratch(nMaxPool);

  let fixedBudget = 0;
  let discBudget = 0;
  let discMass = 0;
  let discIR = 0;
  let otherIR = 0;

  if (!ctx.gas) for (let i = 0; i < nActive; i++) {
    const id = i;
    const uRole = randF32(seed, STREAM_PHOTO_DUST, id, 0);
    const u1 = randF32(seed, STREAM_PHOTO_DUST, id, 1);
    const u2 = randF32(seed, STREAM_PHOTO_DUST, id, 2);
    const g1 = boxMullerF32(
      randF32(seed, STREAM_PHOTO_DUST, id, 3),
      randF32(seed, STREAM_PHOTO_DUST, id, 4),
    );
    const g2 = boxMullerF32(
      randF32(seed, STREAM_PHOTO_DUST, id, 5),
      randF32(seed, STREAM_PHOTO_DUST, id, 6),
    );
    const u3 = randF32(seed, STREAM_PHOTO_DUST, id, 7);

    let nuclear = false;
    let shock = false;
    let diffuse = false;
    let midplane: number | undefined;
    let x = 0;
    let y = 0;
    let z = 0;
    let sx = 0.085;
    let sy = 0.035;
    let sz = hzDust;
    let q: [number, number, number, number] = [0, 0, 0, 1];
    let tauV0 = 0.48 * dustStr;
    let logUmin = 0.2;
    let gradient = 0;
    let gammaPdr = 0.08;
    let detail = 1.28;

    if (uRole < wEll) {
      // Centaurus A (NGC 5128) Orthogonal (~78 deg Minor-Axis) Folded S-Warped Dust Ring/Disc!
      const rEff = Math.max(p.bulgeSize * (1.0 + 0.42 * wEll), 0.08);
      // Concentrated in folded warped ring R in [0.32 .. 1.48] R_e with 2-arm spiral density wave
      const r = rEff * (0.28 + 1.24 * Math.pow(u1, 0.78));
      const phiSpiral = 2.1 * Math.log(Math.max(r / rEff, 0.15));
      const phi = 2.0 * Math.PI * u2 + 0.24 * Math.sin(2.0 * (2.0 * Math.PI * u2 - phiSpiral));
      const wAmp = 0.18 + 0.42 * (p.warpStrength ?? 0.35);
      const warpTilt = wAmp * Math.pow(r / rEff, 1.38) * Math.sin(phi - 0.42);
      const corrZ = 0.026 * rEff * Math.sin(2.0 * phi + (r / rEff) * 3.4);
      const lx = r * Math.cos(phi);
      const ly = r * Math.sin(phi);
      const lz = warpTilt * rEff + corrZ + g2 * 0.018 * rEff;
      // Orthogonal minor-axis orientation (~78 deg = 1.36 rad across spheroid waist!)
      const laneTilt = p.prolate ? 1.34 : 1.24 + 0.18 * Math.min(p.warpStrength ?? 0.35, 1.0);
      const ct = Math.cos(laneTilt);
      const st = Math.sin(laneTilt);
      x = lx;
      y = ct * ly - st * lz;
      z = st * ly + ct * lz;
      const dzdPhi = wAmp * Math.pow(r / rEff, 1.38) * rEff * Math.cos(phi - 0.42);
      const ltx = -r * Math.sin(phi);
      const lty = r * Math.cos(phi);
      const ltz = dzdPhi;
      q = quatFromTangentAndNormal(ltx, ct * lty - st * ltz, st * lty + ct * ltz, 0, -st, ct);
      sx = (0.074 + 0.042 * u3) * rEff * densScale;
      sy = (0.025 + 0.016 * u2) * rEff * densScale;
      sz = 0.016 * rEff;
      const ringEnv = 0.55 + 0.75 * Math.exp(-Math.pow((r / rEff - 0.88) / 0.42, 2));
      tauV0 = (0.46 + 0.58 * u3) * dustStr * tauScale * ringEnv;
      logUmin = 0.54;
      gammaPdr = 0.18;
      detail = 1.36;
    } else {
      // Remap uRole smoothly inside [wEll, 1.0]
      const uSub = (uRole - wEll) / Math.max(1.0 - wEll, 1e-5);
      const polarStr = Math.min(Math.max(p.polarRing ?? 0, 0), 1.0);
      const collStr = Math.min(Math.max(p.collisionalRing ?? 0, 0), 1.0);
      const ramStr = Math.min(Math.max(p.ramPressure ?? 0, 0), 1.0);
      const sepStr = smoothstep01(0.0, 0.45, p.mergerSep ?? 0);
      const barStr = Math.min(Math.max(p.bar, 0), 1.0) * (1.0 - wEll);

      const polarFrac = 0.42 * polarStr;
      const collFrac = 0.38 * collStr;
      const mergerFrac = 0.26 * sepStr;
      const ramFrac = 0.24 * ramStr;
      const barFrac = 0.2 * barStr;
      // Cold GMC layer + Parker-loop chimney budget + 9% nuclear dust spiral (both shares hand-set, unverified)!
      const remDisc = Math.max(0.0, 1.0 - (polarFrac + collFrac + mergerFrac + ramFrac + barFrac));
      const nuclearShare =
        remDisc * 0.09 * (1.0 - 0.62 * ctx.wBar) * smoothstep01(0.02, 0.25, dustStr);
      const armShare =
        (remDisc - nuclearShare) *
        0.74 *
        smoothstep01(0.0, 0.25, p.armStrength * Math.min(ctx.armsEff, 1));

      let cursor = polarFrac;
      if (polarFrac > 1e-4 && uSub < cursor) {
        // Polar-Ring 2-Arm Tightly-Wound Self-Gravitating Spiral Dust (NGC 4650A)
        const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
        const r = 1.42 + 0.92 * u2 + g1 * 0.04;
        const armP = (i % 2) * Math.PI + 3.2 * Math.log(Math.max(r / 1.5, 0.2));
        const phi = u1 < 0.65 ? armP + g2 * 0.22 : 2 * Math.PI * u1;
        const warpPol = 0.06 * (r - 1.5) * Math.sin(phi);
        const ly = r * Math.sin(phi);
        const lz = warpPol + g2 * 0.02;
        x = r * Math.cos(phi);
        y = Math.cos(tilt) * ly - Math.sin(tilt) * lz;
        z = Math.sin(tilt) * ly + Math.cos(tilt) * lz;
        q = quatFromTangentAndNormal(
          -Math.sin(phi),
          Math.cos(tilt) * Math.cos(phi),
          Math.sin(tilt) * Math.cos(phi),
          0,
          -Math.sin(tilt),
          Math.cos(tilt),
        );
        sx = 0.088 * densScale;
        sy = 0.026 * densScale;
        sz = 0.018;
        tauV0 = (0.34 + 0.38 * u3) * dustStr * tauScale;
        logUmin = 0.32;
      } else if (collFrac > 1e-4 && uSub < (cursor += collFrac)) {
        // Off-Centre Eccentric Cartwheel Collisional Ring: JWST MIRI Branching Wagon-Wheel Spokes + Inner/Outer Shock Rims!
        const cxRim = 0.24;
        const cyRim = -0.09;
        const rRimBase = 2.34;
        const qRim = 0.85;
        const paRim = 0.34;
        const cPa = Math.cos(paRim);
        const sPa = Math.sin(paRim);
        const rInner = 0.56;
        if (u1 < 0.5) {
          const nSpokes = 14;
          const spIdx = i % nSpokes;
          const jAng = (randF32(seed, STREAM_PHOTO_VARIATION, 710 + spIdx, 0) - 0.5) * 0.34;
          const spCurv = 0.42 + 0.46 * randF32(seed, STREAM_PHOTO_VARIATION, 710 + spIdx, 1);
          const frac = Math.pow(u2, 0.92);
          const branchShift =
            frac > 0.45 && (i & 3) === 0 ? (frac - 0.45) * 0.26 * (i & 4 ? 1 : -1) : 0.0;
          const phiIn = (2.0 * Math.PI * spIdx) / nSpokes + jAng + branchShift;
          const phiOut = phiIn + chi * spCurv * Math.log(1.0 + 2.8 * frac) + g1 * 0.02;
          const pInX = rInner * Math.cos(phiIn);
          const pInY = rInner * Math.sin(phiIn);
          const lxOut = rRimBase * Math.cos(phiOut);
          const lyOut = rRimBase * qRim * Math.sin(phiOut);
          const pOutX = cxRim + cPa * lxOut - sPa * lyOut;
          const pOutY = cyRim + sPa * lxOut + cPa * lyOut;
          const bow = chi * 0.22 * Math.sin(Math.PI * frac);
          const dxS = pOutX - pInX;
          const dyS = pOutY - pInY;
          const lenS = Math.max(Math.hypot(dxS, dyS), 0.2);
          x = pInX + frac * dxS - (dyS / lenS) * bow;
          y = pInY + frac * dyS + (dxS / lenS) * bow;
          z = g2 * hzDust * 0.62;
          const txS = dxS - (dyS / lenS) * bow * Math.PI * Math.cos(Math.PI * frac);
          const tyS = dyS + (dxS / lenS) * bow * Math.PI * Math.cos(Math.PI * frac);
          q = quatFromTangentAndNormal(txS, tyS, 0);
          sx = 0.082 * densScale;
          sy = 0.019 * densScale;
          sz = hzDust * 0.62;
          tauV0 = (0.36 + 0.4 * u3) * dustStr * tauScale;
          logUmin = 0.58;
          gammaPdr = 0.2;
        } else if (u1 < 0.75) {
          // Inner nuclear S0 dust ring (r ~ 0.56 h_R around primary nucleus)
          const phi = 2.0 * Math.PI * u2;
          const r = rInner * (1.0 + 0.08 * Math.cos(2.0 * phi - 0.4)) + g1 * 0.036;
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
          z = g2 * hzDust * 0.6;
          q = quatFromTangentAndNormal(-Math.sin(phi), Math.cos(phi), 0);
          sx = 0.07 * densScale;
          sy = 0.022 * densScale;
          sz = hzDust * 0.6;
          tauV0 = (0.46 + 0.44 * u3) * dustStr * tauScale;
          logUmin = 0.72;
          gammaPdr = 0.22;
        } else {
          // Compressed inner shock edge of eccentric displaced outer starburst ring!
          const phi = 2.0 * Math.PI * u2;
          const rLoc = rRimBase - 0.035 + g1 * 0.028 + 0.04 * Math.sin(3.0 * phi + 1.1);
          const lx = rLoc * Math.cos(phi);
          const ly = rLoc * qRim * Math.sin(phi);
          x = cxRim + cPa * lx - sPa * ly;
          y = cyRim + sPa * lx + cPa * ly;
          z = g2 * hzDust * 0.62;
          const dxT = -Math.sin(phi);
          const dyT = qRim * Math.cos(phi);
          q = quatFromTangentAndNormal(cPa * dxT - sPa * dyT, sPa * dxT + cPa * dyT, 0);
          sx = 0.086 * densScale;
          sy = 0.022 * densScale;
          sz = hzDust * 0.62;
          tauV0 = (0.42 + 0.48 * u3) * dustStr * tauScale;
          logUmin = 1.08;
          gammaPdr = 0.38;
        }
      } else if (mergerFrac > 1e-4 && uSub < (cursor += mergerFrac)) {
        const sep = Math.max(p.mergerSep ?? 0.5, 0.35);
        const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
        const cx = sep * Math.cos(mAng);
        const cy = sep * Math.sin(mAng);
        const cz = sep * 0.16 * Math.sin(mAng * 1.5);
        const t = 0.22 + 0.62 * u1;
        const bow = 0.22 * sep * Math.sin(Math.PI * t);
        const lat = bow + g1 * 0.14;
        x = t * cx - Math.sin(mAng) * lat;
        y = t * cy + Math.cos(mAng) * lat;
        z = t * cz + g2 * 0.055;
        const ang =
          mAng + Math.atan2(bow * Math.PI * Math.cos(Math.PI * t), sep) + (u2 - 0.5) * 0.28;
        q = quatFromTangentAndNormal(Math.cos(ang), Math.sin(ang), 0.14 * g2);
        sx = (0.075 + 0.055 * u3) * densScale;
        sy = (0.024 + 0.018 * u2) * densScale;
        sz = 0.03;
        tauV0 = (0.44 + 0.52 * u3) * dustStr * tauScale;
        logUmin = 0.96;
        gammaPdr = 0.32;
        detail = 1.36;
      } else if (ramFrac > 1e-4 && uSub < (cursor += ramFrac)) {
        // Jellyfish Ram-Pressure Stripping: Upstream Compressed Bow-Shock Dust Arc + Stripped Tentacles!
        const cRam = Math.cos(ctx.ramAngleRad);
        const sRam = Math.sin(ctx.ramAngleRad);
        if (u1 < 0.26) {
          const phi = ctx.ramAngleRad + Math.PI + (u2 - 0.5) * 1.55;
          const r = 1.02 + g1 * 0.045;
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
          z = g2 * hzDust * 0.7;
          q = quatFromTangentAndNormal(-Math.sin(phi), Math.cos(phi), 0);
          sx = 0.082 * densScale;
          sy = 0.024 * densScale;
          sz = hzDust * 0.72;
          tauV0 = (0.48 + 0.45 * u3) * dustStr * tauScale;
          logUmin = 0.92;
          gammaPdr = 0.3;
        } else {
          const tentId = i % 6;
          const latBase = ((tentId - 2.5) / 2.5) * 0.9;
          const dist = 0.45 + 3.15 * Math.pow(u2, 0.85);
          const lat =
            latBase * (1 + 0.12 * dist) + 0.1 * Math.sin(dist * 2.6 + tentId * 1.7) + g1 * 0.038;
          x = cRam * dist - sRam * lat;
          y = sRam * dist + cRam * lat;
          z = -0.14 * dist + g2 * 0.026;
          q = quatFromTangentAndNormal(cRam, sRam, -0.14);
          sx = 0.085 * densScale;
          sy = 0.024 * densScale;
          sz = 0.024;
          tauV0 = (0.28 + 0.34 * (1 - dist / 3.8)) * dustStr * tauScale;
          logUmin = 0.48;
        }
      } else if (barFrac > 1e-4 && uSub < (cursor += barFrac)) {
        // C1 Athanassoula Leading-Edge Bar Shocks Wrapping onto Orthogonal x2 ILR Starburst Ring!
        const bLen = Math.max(p.barLen, 0.25);
        const cB = Math.cos(ctx.barAngleRad);
        const sB = Math.sin(ctx.barAngleRad);
        const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
        const bX2 = 0.76 * aX2;
        if (u1 < 0.3) {
          // Orthogonal x2 ILR starburst ring (elongated along y_bar, blazing in MIRI PAH!)
          const th = 2.0 * Math.PI * u2;
          const lx = (bX2 + g1 * 0.012 * bLen) * Math.cos(th);
          const ly = (aX2 + g1 * 0.014 * bLen) * Math.sin(th);
          const ltx = -bX2 * Math.sin(th) * chi;
          const lty = aX2 * Math.cos(th) * chi;
          x = cB * lx - sB * ly;
          y = sB * lx + cB * ly;
          z = g2 * hzColdGmc * 0.75;
          q = quatFromTangentAndNormal(cB * ltx - sB * lty, sB * ltx + cB * lty, 0);
          sx = 0.048 * Math.max(bLen, 0.5) * densScale;
          sy = 0.017 * Math.max(bLen, 0.5) * densScale;
          sz = hzColdGmc * 0.85;
          tauV0 = (0.58 + 0.48 * u3) * dustStr * tauScale;
          logUmin = 1.25;
          gammaPdr = 0.45;
        } else {
          const armSign = i % 2 === 0 ? 1 : -1;
          const sFrac = u2;
          const [lx0, ly0] = barDustSpine(ctx, armSign, sFrac, bLen);
          const ds = 0.014;
          const [lxA, lyA] = barDustSpine(ctx, armSign, Math.max(0.0, sFrac - ds), bLen);
          const [lxB, lyB] = barDustSpine(ctx, armSign, Math.min(1.0, sFrac + ds), bLen);
          const dlx = lxB - lxA;
          const dly = lyB - lyA;
          const dn = Math.max(Math.hypot(dlx, dly), 1e-6);
          const nxL = -dly / dn;
          const nyL = dlx / dn;
          const lx = lx0 + nxL * g1 * 0.011 * bLen;
          const ly = ly0 + nyL * g1 * 0.011 * bLen;

          x = cB * lx - sB * ly;
          y = sB * lx + cB * ly;
          z = g2 * hzColdGmc * 0.8;
          q = quatFromTangentAndNormal(cB * dlx - sB * dly, sB * dlx + cB * dly, 0);
          sx = 0.068 * Math.max(bLen, 0.45) * densScale;
          sy = 0.017 * Math.max(bLen, 0.45) * densScale;
          sz = hzColdGmc * 0.85;
          tauV0 = (0.52 + 0.5 * u3) * dustStr * tauScale;
          logUmin = 0.62;
          gammaPdr = 0.18;
          detail = 1.35;
        }
      } else if (nuclearShare > 1e-4 && uSub < (cursor += nuclearShare)) {
        // Multi-arm inflowing nuclear dust spiral as in M51 / NGC 1097 (r = 0.024..0.30 h_R hand-set, unverified)!
        const r = 0.024 * Math.pow(0.3 / 0.024, u1);
        nuclear = true;
        const mNuc = Math.max(3, ctx.armsEff || 3);
        const armNuc = i % mNuc;
        const wigNuc = 0.14 * Math.sin(3.8 * Math.log(r / 0.024) + armNuc * 2.1);
        const phi =
          ctx.barAngleRad +
          (2.0 * Math.PI * armNuc) / mNuc +
          chi * (Math.log(r / 0.024) / 0.29 + wigNuc) +
          g1 * 0.14;
        x = r * Math.cos(phi);
        y = r * Math.sin(phi);
        z = g2 * Math.min(hzColdGmc * 0.62, Math.max(0.09 * r, 0.0028));
        const pitchNuc = Math.atan(0.29);
        const tang = phi + chi * (Math.PI * 0.5 - pitchNuc) + (u2 - 0.5) * 0.24;
        q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
        sx = Math.max(0.27 * r, 0.0082) * densScale;
        sy = Math.max(0.078 * r, 0.0028) * densScale;
        sz = Math.min(hzColdGmc * 0.68, Math.max(0.11 * r, 0.0032));
        const nucTurb = Math.min(Math.exp(0.36 * g2 - 0.065), 2.3);
        tauV0 =
          (0.74 + 0.92 * u3) *
          nucTurb *
          dustStr *
          tauScale *
          (1.0 - 0.35 * smoothstep01(0.22, 0.3, r));
        logUmin = 0.95;
        gradient = 1.1;
        gammaPdr = 0.3;
        detail = 1.5;
      } else if (armShare > 1e-4 && uSub < (cursor += armShare)) {
        // Roberts (1969) Mach-Gated Asymmetric Concave Dust Shocks + 30-55 deg Feathers + Outer Branches + Flocculent Wavelets!
        const aBlend = Math.pow(Math.min(Math.max(p.armStrength, 0.0), 1.0), 0.72);
        const aPos = smoothstep01(0.0, 0.38, Math.max(p.armStrength, 0.0));
        const uArmRole = (cursor - uSub) / Math.max(armShare, 1e-6);
        const isFloccWavelet =
          ctx.wFlocc > 0.15 && u3 < 0.75 * ctx.wFlocc && ctx.flocWavelets.length > 0;
        const isSpur = !isFloccWavelet && uArmRole < 0.36 && ctx.spurs.length > 0;
        const isBranch =
          !isFloccWavelet && !isSpur && uArmRole < 0.48 && ctx.armBranches.length > 0;

        if (isFloccWavelet) {
          const fw = ctx.flocWavelets[i % ctx.flocWavelets.length]!;
          const dPhi = (u1 * 2.0 - 1.0) * fw.dPhiHalf * 1.35;
          const phi = fw.phi0 + dPhi;
          // Dust sits on inner concave edge (-0.022 h_R) of sheared flocculent wavelet
          const r = Math.max(
            0.16,
            fw.r0 * Math.exp(chi * dPhi * fw.tanPitchLocal) - 0.022 + g1 * fw.sigR * 0.48,
          );
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
          midplane = evalYoungMidplaneZ(ctx, r, phi);
          const fl = evalFlocculentResponse(ctx, r, phi, -0.02);
          const tangFl = fl.tangentAngle + (u2 - 0.5) * 0.28;
          q = quatFromTangentAndNormal(Math.cos(tangFl), Math.sin(tangFl), 0);
          sx = (0.056 + 0.036 * u2) * densScale;
          sy = (0.015 + 0.011 * u3) * densScale;
          sz = hzDust * 0.65;
          tauV0 =
            (0.44 + 0.54 * u2) *
            dustStr *
            tauScale *
            Math.exp(-0.22 * r) *
            evalBarSweptGap(ctx, x, y);
          logUmin = 0.48;
          gradient = 0.16;
          gammaPdr = 0.16;
          detail = 1.44;
        } else if (isSpur) {
          const sIdx = i % ctx.spurs.length;
          const sp = ctx.spurs[sIdx]!;
          const pt = evalSpurPoint(ctx, sIdx, u1, 0.0);
          const phiDisc = 2.0 * Math.PI * u2;
          const phi = phiDisc + aPos * wrapAnglePi(pt.phi + g1 * 0.013 - phiDisc);
          const r = pt.r;
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
          midplane = evalYoungMidplaneZ(ctx, r, phi);
          const tangSpur = pt.tangentAngle + (u3 - 0.5) * 0.18;
          q = quatFromTangentAndNormal(Math.cos(tangSpur), Math.sin(tangSpur), 0);
          sx = (0.048 + 0.032 * u2) * densScale;
          sy = (0.0082 + 0.0062 * u3) * densScale;
          sz = hzDust * 0.6;
          const cTurbSp = Math.min(Math.exp(0.38 * g2 - 0.072), 2.4);
          tauV0 =
            (0.32 + 0.38 * u3) *
            (1.0 - 0.48 * Math.pow(u1, 1.25)) *
            cTurbSp *
            sp.amp *
            dustStr *
            tauScale *
            Math.exp(-0.21 * r) *
            evalBarSweptGap(ctx, x, y);
          logUmin = 0.38;
          gradient = 0.15;
          gammaPdr = 0.14;
          detail = 1.48;
        } else if (isBranch) {
          const br = ctx.armBranches[i % ctx.armBranches.length]!;
          const r = br.rFork + Math.max(br.rMax - br.rFork, 0.25) * Math.pow(u1, 0.84);
          const kin = evalSpiralKinematics(ctx, r);
          const phiTarget = evalArmBranchAngleAtR(ctx, br, r, kin.dustPhaseRad);
          const scatter = (0.014 + 0.03 * p.flocc) * (1.7 - 0.7 * aBlend);
          const oneSided = -chi * Math.abs(g1) * scatter * 0.55 + g1 * scatter * 0.25;
          const phiDisc = 2.0 * Math.PI * u2;
          const phi = phiDisc + aPos * wrapAnglePi(phiTarget + oneSided - phiDisc);
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
          midplane = evalYoungMidplaneZ(ctx, r, phi);
          const pitchBr = Math.atan(br.tanPitchBranch);
          const tang = phi + chi * (Math.PI * 0.5 - pitchBr) + (u2 - 0.5) * 0.22;
          q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
          sx = (0.054 + 0.034 * u2) * densScale;
          sy = (0.01 + 0.008 * u3) * densScale;
          sz = hzColdGmc * 0.88;
          const forkEnv = smoothstep01(br.rFork, br.rFork + 0.18, r);
          tauV0 =
            (0.36 + 0.42 * u3) *
            br.amp *
            forkEnv *
            dustStr *
            tauScale *
            Math.exp(-0.22 * r) *
            evalBarSweptGap(ctx, x, y);
          logUmin = 0.44;
          gradient = 0.16;
          gammaPdr = 0.16;
          detail = 1.46;
        } else {
          // Asymmetric concave spiral shock spine (65% razor-sharp IRDC shock core + 35% sheared turbulent GMC envelope!)
          const rMin = 0.12 + ctx.wBar * (barTipRadius(ctx) - 0.12);
          const r = rMin + (3.32 - Math.min(rMin, 2.5)) * Math.pow(u1, 0.8);
          const armK = i % Math.max(1, ctx.armsEff);
          const kin = evalSpiralKinematics(ctx, r);
          const phiTarget = spiralArmAngleAtR(ctx, armK, r, kin.dustPhaseRad);
          const isRazorCore = i % 20 < 13;
          shock = true;
          const scatter =
            ((0.014 + 0.038 * p.flocc) / Math.max(ctx.armsEff * 0.5, 1)) * (1.8 - 0.8 * aBlend);
          // Asymmetric shock profile: sharp upstream concave cut, extended downstream sheared tail!
          const dPhiShock = isRazorCore
            ? -chi * Math.abs(g1) * scatter * 0.36 + g1 * scatter * 0.22
            : -chi * Math.abs(g1) * scatter * 0.72 + g1 * scatter * 0.38;
          const phiDisc = 2.0 * Math.PI * u2;
          const phi = phiDisc + aPos * wrapAnglePi(phiTarget + dPhiShock - phiDisc);
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
          midplane = evalYoungMidplaneZ(ctx, r, phi);
          let pitchLoc = Math.atan(ctx.tanPitch * (ctx.arms[armK]?.pitchMult ?? 1));
          if (ctx.wBar > 1e-3) {
            const uLog = Math.min(Math.max(Math.log(Math.max(r, rMin) / rMin), 0.0), 0.5);
            pitchLoc = (1.0 - 0.5 * ctx.wBar) * pitchLoc + ctx.wBar * pitchLoc * uLog;
          }
          const angleJitter = isRazorCore
            ? (u2 - 0.5) * 0.18
            : -chi * (0.18 + 0.3 * u2) + (u3 - 0.5) * 0.26;
          const tang = phi + chi * (Math.PI * 0.5 - pitchLoc) + angleJitter;
          q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
          sx = (isRazorCore ? 0.056 + 0.036 * u2 : 0.064 + 0.042 * u2) * densScale;
          sy =
            (isRazorCore ? 0.0084 + 0.006 * u3 : 0.016 + 0.012 * u3) *
            densScale *
            (1.48 - 0.48 * aBlend);
          sz = hzColdGmc * (isRazorCore ? 0.84 : 0.96);
          const shockBoost = 0.42 + 0.82 * kin.shockGate * aBlend;
          // Lognormal supersonic ISM turbulence clumping factor (mean ~ 1.0) + broken filament gaps along arm
          const armSegTurb =
            0.72 +
            0.48 * Math.sin(5.3 * Math.log(Math.max(r, 0.14)) + 2.0 * phiTarget + armK * 1.9);
          const cTurb = Math.min(Math.exp(0.42 * g2 - 0.088), 2.55) * Math.max(armSegTurb, 0.22);
          tauV0 =
            (isRazorCore ? 0.42 + 0.52 * u3 : 0.26 + 0.34 * u3) *
            cTurb *
            shockBoost *
            dustStr *
            tauScale *
            Math.exp(-0.21 * r) *
            evalBarSweptGap(ctx, x, y);
          logUmin = 0.62;
          gradient = 0.18;
          gammaPdr = isRazorCore ? 0.22 : 0.17;
          detail = isRazorCore ? 1.5 : 1.4;
        }
      } else {
        // Dedicated Cold GMC Midplane + Turbulent Sheared Inter-Arm PAH Web (r = 0.06..2.45 h_R) + Parker Chimneys!
        const r = Math.min(
          0.05 - (Math.log(Math.max(u1, 1e-5)) + Math.log(Math.max(u2, 1e-5))) * 0.4,
          2.45,
        );
        const outerTaper = 1.0 - smoothstep01(1.78, 2.44, r);
        const phi = 2.0 * Math.PI * u3;
        const corrZ = 0.012 * Math.sin(3.0 * phi + r * 2.5);
        x = r * Math.cos(phi);
        y = r * Math.sin(phi);
        const baseZ = evalYoungMidplaneZ(ctx, r, phi) + corrZ;
        const gap = evalBarSweptGap(ctx, x, y);
        const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.2);
        const isChimneySlot = i % 7 === 0 && r < 2.25;

        if (isChimneySlot && knotsCont > 1e-3 && r > 0.34) {
          // Smoothly extrude magnetized Parker-instability arches outside the central bulge (superbubble breakout; heights hand-set, unverified)
          const signZ = g2 >= 0 ? 1 : -1;
          const wChim = smoothstep01(0.0, 0.35, knotsCont) * smoothstep01(0.34, 0.72, r);
          const hPillar =
            wChim * (0.042 + 0.13 * Math.min(Math.abs(g2), 1.6) * 0.6) * (0.7 + 0.5 * knotsCont);
          z = baseZ + signZ * hPillar + (1.0 - wChim) * g2 * hzColdGmc * 0.8;
          const tang = phi + chi * (Math.PI * 0.5 - 0.45) + (u2 - 0.5) * 0.42;
          const tx =
            (1.0 - 0.55 * wChim) * Math.cos(tang) +
            0.55 * wChim * (0.45 * Math.cos(tang) + 0.18 * g1);
          const ty =
            (1.0 - 0.55 * wChim) * Math.sin(tang) +
            0.55 * wChim * (0.45 * Math.sin(tang) + 0.18 * g2);
          const tz = 0.62 * wChim * signZ;
          q = quatFromTangentAndNormal(tx, ty, tz, 1, 0, 0);
          sx = (0.068 + 0.042 * u2) * densScale;
          sy = (0.036 + 0.02 * (1.0 - 0.3 * wChim)) * densScale;
          sz = (hzColdGmc * 1.15 + wChim * 0.024) * densScale;
          tauV0 = (0.15 + 0.18 * u1) * dustStr * tauScale * Math.exp(-0.28 * r) * outerTaper * gap;
        } else {
          // Sheared oblique inter-arm cold PAH/dust filaments (25-48 deg pitch -> ZERO concentric circular striping!)
          diffuse = randF32(seed, STREAM_PHOTO_DUST, id, 11) < 0.8;
          midplane = baseZ - (diffuse ? 0.5 * corrZ : 0);
          const shearPitch = 0.44 + 0.42 * u2 + (u1 - 0.5) * 0.36;
          const tang = phi + chi * (Math.PI * 0.5 - shearPitch);
          q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
          sx = (0.125 + 0.072 * Math.min(r, 2.0) * 0.45) * densScale;
          sy = (0.058 + 0.038 * Math.min(r, 2.0) * 0.45) * densScale;
          sz = hzColdGmc * 0.88;
          const cTurbIa = Math.min(Math.exp(0.36 * g1 - 0.065), 2.3);
          tauV0 =
            (0.14 + 0.17 * u1) *
            cTurbIa *
            dustStr *
            tauScale *
            Math.exp(-0.32 * r) *
            outerTaper *
            gap;
        }
        logUmin = 0.22;
        gradient = 0.17;
        gammaPdr = 0.07;
        detail = 1.38;
      }

      // Superbubble feedback cavities (Weaver et al. 1977; sizes hand-set, unverified): evacuate OB/SN-blown ISM voids & sweep dust onto ragged rims!
      const bubGate = smoothstep01(0.05, 0.35, Math.min(Math.max(p.knots, 0.0), 1.0));
      if (bubGate > 1e-3 && ctx.superbubbles.length > 0) {
        for (let b = 0; b < ctx.superbubbles.length; b++) {
          const bub = ctx.superbubbles[b]!;
          const dxB = x - bub.x;
          const dyB = y - bub.y;
          const maxBound = bub.radius * bub.aspect * 1.42;
          if (Math.abs(dxB) > maxBound || Math.abs(dyB) > maxBound) continue;
          const caB = Math.cos(bub.angleRad);
          const saB = Math.sin(bub.angleRad);
          const uxB = (dxB * caB + dyB * saB) / bub.aspect;
          const uyB = -dxB * saB + dyB * caB;
          const rEll = Math.hypot(uxB, uyB);
          const thB = Math.atan2(uyB, uxB);
          const rHarm =
            bub.radius *
            (1.0 +
              bub.harmA2 * Math.cos(2.0 * thB + bub.harmP2) +
              bub.harmA3 * Math.cos(3.0 * thB + bub.harmP3));
          if (rEll < rHarm && rHarm > 1e-4) {
            // Keep both evacuated interiors and swept rims at their feedback sites.
            diffuse = false;
            const dNorm = rEll / rHarm;
            if (i % 10 < 7) {
              // Sweep 70% of interior dust onto the compressed ragged superbubble shell wall!
              const targetNorm = 0.96 + 0.2 * u3;
              const push = 1.0 + bubGate * (targetNorm / Math.max(dNorm, 0.1) - 1.0);
              x = bub.x + dxB * push;
              y = bub.y + dyB * push;
              const rimTang = Math.atan2(dyB, dxB) + Math.PI * 0.5 + (u2 - 0.5) * 0.25;
              q = quatFromTangentAndNormal(Math.cos(rimTang), Math.sin(rimTang), 0);
              sy *= 1.0 - 0.32 * bubGate;
              tauV0 *= 1.0 + 0.36 * bubGate;
              logUmin += 0.34 * bubGate;
              gammaPdr = Math.min(1.0, gammaPdr + 0.14 * bubGate);
              detail = Math.max(detail, 1.48);
            } else {
              // Evacuate remaining 30% inside the hot X-ray / H II cavity!
              const cavFade = 0.1 + 0.9 * smoothstep01(0.52, 0.98, dNorm);
              tauV0 *= 1.0 - bubGate * (1.0 - cavFade);
            }
            break;
          }
        }
      }
    }

    const entrance = exactBudgetMode ? 1 : Math.max(0, Math.min(nEff - i, 1));
    let mass = tauV0 * columnArea(sx, sy, sz);
    // Evaluate the radiation field after any displacement onto a bubble rim.
    const radius = Math.hypot(x, y);
    const redistribute = midplane !== undefined || nuclear;
    if (redistribute) discBudget += entrance * mass;
    else fixedBudget += entrance * mass;
    // Reweight the native proposals in place. The diffuse proposal falls as
    // exp(-r/0.4) and its peak column as exp(-0.32r), so adding 2.1 to
    // the exponent gives a scale length of 1.39 before taper and cloud area.
    // Keep the colder arm component more concentrated and cap the correction
    // in the outskirts where there are very few clouds to share the mass.
    if (nuclear) mass *= 1.5;
    if (midplane !== undefined) {
      mass *= diffuse ? 0.31 * Math.exp(2.1 * radius) : Math.exp(1.25 * Math.min(radius, 2.2));
      // Add centre scatter and internal width in quadrature. Finer pools
      // resolve smaller clouds without collapsing the ensemble into a sheet.
      // Keep height independent of the original lognormal column draw (g2).
      const size = randF32(seed, STREAM_PHOTO_DUST, id, 8);
      const height = boxMullerF32(
        randF32(seed, STREAM_PHOTO_DUST, id, 9),
        randF32(seed, STREAM_PHOTO_DUST, id, 10),
      );
      // Diffuse material fills a layer about 42% of the stellar height.
      // Cold knots wander in a thinner layer, leaving holes between them.
      const layerHeight = diffuse ? 1.2 * coldHeight : coldHeight;
      sz = layerHeight * (diffuse ? 0.95 : Math.min(0.85, (0.38 + 0.38 * size) * densScale));
      z = midplane + height * Math.sqrt(layerHeight ** 2 - sz ** 2);
      // Only a small fraction of the log contrast belongs on whole clouds.
      // The rest is resolved along the chord, where it cannot move IR power
      // from many faint emitters into a single bright Gaussian.
      mass *= gmcColumn(seed, x, y, z);
      mass *= 1 - warpTaper * smoothstep01(1.25, 1.8, radius);
    }
    if (redistribute) discMass += entrance * mass;

    // Inter-arm clouds have no preferred bearing. The shock population
    // retains the arm tangent and concentrates its mass across the spine.
    if (diffuse) {
      const angle = Math.PI * randF32(seed, STREAM_PHOTO_DUST, id, 18);
      q = quatFromTangentAndNormal(Math.cos(angle), Math.sin(angle), 0);
      sy = Math.min(sx, 3.25 * sz);
    }
    if (shock) sy *= 0.8;
    // Preserve the vertical second moment even for very thick discs.
    // Bound both in-plane axes before converting mass back to peak tau
    // because the shortest axis can change when narrowing a filament.
    sx = Math.max(sx, sz / 4);
    sy = Math.max(sy, sz / 4);
    const limit = 4 * Math.min(sx, sy, sz);
    sx = Math.min(sx, limit);
    sy = Math.min(sy, limit);
    tauV0 = mass / columnArea(sx, sy, sz);
    const rSph = Math.hypot(x, y, z);
    // The normalised ridges radiate the full IR budget. Calibrate the aromatic
    // fraction against the NIRCam 3.3 µm excess without scaling the absorbed
    // luminosity or changing the survey colour mapping.
    const qPah = Math.min(Math.max(0.02 - 0.003 * rSph + (u3 - 0.5) * 0.012, 0.006), 0.045);
    const logUClamped = Math.min(Math.max(logUmin - gradient * radius, -0.85), 1.35);
    // Starlight is more centrally concentrated than the gas. Effective
    // heating length ~0.69 h_R restores the absorbed radial profile. The same
    // correction must appear in the denominator and each emitted record.
    const irWeight = mass * Math.exp(-1.45 * rSph) * (1.0 + 0.65 * Math.max(logUClamped, 0));
    if (redistribute) discIR += entrance * irWeight;
    else otherIR += entrance * irWeight;

    const o = i * DUST_STRIDE;
    scratch[o + 0] = x;
    scratch[o + 1] = y;
    scratch[o + 2] = z;
    scratch[o + 3] = sx;
    scratch[o + 4] = sy;
    scratch[o + 5] = sz;
    scratch[o + 6] = q[0];
    scratch[o + 7] = q[1];
    scratch[o + 8] = q[2];
    scratch[o + 9] = q[3];
    scratch[o + 10] = tauV0;
    scratch[o + 11] = irWeight;
    scratch[o + 12] = qPah;
    scratch[o + 13] = logUClamped;
    scratch[o + 14] = Math.min(Math.max(gammaPdr, 0.0), 1.0);
    scratch[o + 15] = detail;
    scratch[o + 16] = Number(redistribute);
  }

  if (ctx.gas) {
    const { nearby, splats, diagnostics } = emitGasFieldDust(ctx.gas, nActive, gActivate);
    ctx.gas.catalogue = diagnostics;
    if ((ctx.params.localBubble ?? 0) > 0) ctx.gas.solarLayer = solarLayer(ctx.gas);
    // Deposit the UV field on exposed molecular surfaces, including
    // neighbouring parcels. A shell of zero radius has zero power.
    // The compact kernel and its derivative vanish at the search bound.
    const uv = new Float64Array(splats.length);
    const soft = .035 / ctx.gas.kpcPerUnit;
    const heights = new Map(ctx.superbubbles.map(b =>
      [b, b.z ?? evalYoungMidplaneZ(ctx, Math.hypot(b.x, b.y), Math.atan2(b.y, b.x))]));
    for (let i = 0; i < splats.length; i++) {
      const s = splats[i]!;
      if (s.phase === 'HI' || s.phase === 'ep') break;
      for (const b of nearby(s.x, s.y)) {
        const width = soft + .48 * b.radius;
        const reach = b.radius + 2 * width;
        const power = (b.radius / soft) ** 2;
        const z = heights.get(b)!;
        const dx = s.x - b.x, dy = s.y - b.y;
        if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
        const d = Math.sqrt(dx * dx + dy * dy + (s.z - z) ** 2);
        const rim = Math.max(0, 1 - ((d - b.radius) / (2 * width)) ** 2);
        uv[i]! += power * rim * rim;
      }
    }
    for (const [rank, s] of splats.entries()) {
      const o = rank * DUST_STRIDE;
      const r = Math.hypot(s.x, s.y, s.z);
      // A porous packet exposes more of its mass to UV than an
      // optically thick one. Model variations in covering per persistent
      // rank. Redistribute the same absorbed bolometric budget below.
      const holes = randF32(seed, STREAM_PHOTO_DUST, rank, 44);
      const exposed = (.1 + 6 * holes ** 5) / (1 + .28 * s.tau);
      // Overlapping shells share a finite illuminated area.
      const field = exposed * (.42 + 3 * uv[rank]! / (1 + uv[rank]!));
      const heating = Math.log10(1 + field);
      const u = Math.max(priors.heatFloor, priors.heatCentre - priors.heatGradient * r) + heating;
      const ir = s.tau * columnArea(s.sx, s.sy, s.sz) * Math.exp(-priors.heatDecay * r)
        * (1 + priors.heatBoost * Math.max(u, 0)) * (.65 + field);
      // Avoid allocating and spreading a 17-element array per
      // packet during each edit. Keep the scratch ABI unchanged.
      scratch[o] = s.x;
      scratch[o + 1] = s.y;
      scratch[o + 2] = s.z;
      scratch[o + 3] = s.sx;
      scratch[o + 4] = s.sy;
      scratch[o + 5] = s.sz;
      for (let j = 0; j < 4; j++) scratch[o + 6 + j] = s.orientation[j]!;
      scratch[o + 10] = s.tau;
      scratch[o + 11] = ir;
      scratch[o + 12] = Math.max(priors.pahFloor, priors.pahCentre - priors.pahGradient * r);
      scratch[o + 13] = u;
      scratch[o + 14] = Math.min(1, priors.pdrFraction + heating * .25);
      scratch[o + 15] = s.detail;
      scratch[o + 16] = 2;
      discIR += ir;
    }
    discBudget = diagnostics.budget / (2 * Math.PI);
  }

  // Normalise the realised, rank-faded sample, including partially activated
  // clouds. The cascade must not borrow mass from rings or extraplanar dust.
  const correction = discMass > 0 ? discBudget / discMass : 1;
  const denom = Math.max(otherIR + correction * discIR, 1e-12);
  for (let i = 0; i < nActive; i++) {
    const o = i * DUST_STRIDE;
    const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
    const weight = scratch[o + 16] === 2 ? 1 : entrance * (scratch[o + 16] ? correction : 1);
    const irWeight = scratch[o + 11] ?? 0;
    const irBolLum = weight * ((absorbedBolLum1e6Lsun * irWeight) / denom);
    const tauEff = weight * (scratch[o + 10] ?? 0);
    writer.emit({
      x: scratch[o + 0] ?? 0,
      y: scratch[o + 1] ?? 0,
      z: scratch[o + 2] ?? 0,
      sx: scratch[o + 3] ?? 0.08,
      sy: scratch[o + 4] ?? 0.03,
      sz: scratch[o + 5] ?? 0.015,
      qx: scratch[o + 6] ?? 0,
      qy: scratch[o + 7] ?? 0,
      qz: scratch[o + 8] ?? 0,
      qw: scratch[o + 9] ?? 1,
      lum1e6Lsun: irBolLum,
      u0: scratch[o + 12] ?? 0.03,
      u1: scratch[o + 13] ?? 0.2,
      tauV0: tauEff,
      microDetail: scratch[o + 15] ?? 1.28,
      dustOrNeb: scratch[o + 14] ?? 0.08,
      clsId: 0,
      component: SplatComponent.DUST_EMISSION,
      archetype: SplatArchetype.FRACTAL_DUST,
      isDustEmission: true,
      isDustExtinction: true,
      seedId: 100000 + i,
    });
  }
  // Independent of redistribution and half packing. κ_V is still unknown,
  // so conserve integrated optical depth (scene units squared).
  return 2 * Math.PI * (discBudget + fixedBudget);
}
