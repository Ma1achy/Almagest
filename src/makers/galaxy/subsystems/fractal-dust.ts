import { dustLane } from './lanes';
import { planarDustLight } from './s0-dust';
import { columnArea } from '../physics/dust-budget';
import { solarLayer } from '../physics/dust/density';
import { emitGasFieldDust } from './gas-dust';
import { params as priors } from '../physics/data/params';
import { randF32 } from '../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../universe/stream/names';
import { smoothstep01, type GalaxyStructureContext } from './galaxy-field';
import { boxMullerF32, quatFromTangentAndNormal } from './disc/rotation';
import { evalYoungMidplaneZ } from './disc/warp';
import type { SplatBufferWriter } from './writer';
import { gmcColumn, coldCloud } from './dust/cloud';
import { polarLane } from './dust/polar';
import { collisionRim } from './dust/rim';
import { mergerLane, ramPressure } from './dust/tides';
import { barLane, nuclearLane } from './dust/bar';
import { spiralDust } from './dust/spiral';
import { writeDust } from './dust/emission';
import { DUST_STRIDE } from './strides';

export { columnArea } from '../physics/dust-budget';

let dustScratchCap = 0;
let dustF32 = new Float32Array(0);

function ensureDustScratch(n: number): Float32Array {
  if (n > dustScratchCap) {
    dustScratchCap = Math.max(n, 8192);
    dustF32 = new Float32Array(dustScratchCap * DUST_STRIDE);
  }
  return dustF32;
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
  useColumn = true,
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
  const gActivate = exactBudgetMode ? 1.0 : Math.pow(Math.min(dustStr / 0.22, 1.0), 0.55);
  const nEff = gActivate * nMaxPool;
  const nActive = exactBudgetMode || (useColumn && ctx.gas) ? nMaxPool : Math.min(nMaxPool, Math.ceil(nEff));
  if (nActive <= 0) return 0;

  const hzDust = Math.max(p.thick * 0.24, 0.009);
  const hzColdGmc = Math.max(p.thick * 0.14, 0.0075);
  const coldHeight = 0.35 * Math.max(p.thick * 0.68, 0.015);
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

  if (!useColumn || !ctx.gas) for (let i = 0; i < nActive; i++) {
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
      const rEff = Math.max(p.bulgeSize * (1.0 + 0.42 * wEll), 0.08);
      const r = rEff * (0.28 + 1.24 * Math.pow(u1, 0.78));
      const phiSpiral = 2.1 * Math.log(Math.max(r / rEff, 0.15));
      const phi = 2.0 * Math.PI * u2 + 0.24 * Math.sin(2.0 * (2.0 * Math.PI * u2 - phiSpiral));
      const wAmp = 0.18 + 0.42 * (p.warpStrength ?? 0.35);
      const warpTilt = wAmp * Math.pow(r / rEff, 1.38) * Math.sin(phi - 0.42);
      const corrZ = 0.026 * rEff * Math.sin(2.0 * phi + (r / rEff) * 3.4);
      const lx = r * Math.cos(phi);
      const ly = r * Math.sin(phi);
      const lz = warpTilt * rEff + corrZ + g2 * 0.018 * rEff;
      const { ct, st, ...position } = dustLane(p, lx, ly, lz);
      ({ x, y, z } = position);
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
      const remDisc = Math.max(0.0, 1.0 - (polarFrac + collFrac + mergerFrac + ramFrac + barFrac));
      const nuclearShare =
        remDisc * 0.09 * (1.0 - 0.62 * ctx.wBar) * smoothstep01(0.02, 0.25, dustStr);
      const armShare =
        (remDisc - nuclearShare) *
        0.74 *
        smoothstep01(0.0, 0.25, p.armStrength * Math.min(ctx.armsEff, 1));

      let cursor = polarFrac;
      if (polarFrac > 1e-4 && uSub < cursor) {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin } = polarLane({
          p, i, u1, u2, u3, g1, g2, densScale, tauScale, dustStr, x, y, z, sx,
          sy, sz, q, tauV0, logUmin,
        }));
      } else if (collFrac > 1e-4 && uSub < (cursor += collFrac)) {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr } = collisionRim({
          chi, seed, i, u1, u2, u3, g1, g2, hzDust, densScale, tauScale, dustStr,
          x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr,
        }));
      } else if (mergerFrac > 1e-4 && uSub < (cursor += mergerFrac)) {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail } = mergerLane({
          p, u1, u2, u3, g1, g2, densScale, tauScale, dustStr, x, y, z, sx,
          sy, sz, q, tauV0, logUmin, gammaPdr, detail,
        }));
      } else if (ramFrac > 1e-4 && uSub < (cursor += ramFrac)) {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr } = ramPressure({
          ctx, i, u1, u2, u3, g1, g2, hzDust, densScale, tauScale, dustStr,
          x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr,
        }));
      } else if (barFrac > 1e-4 && uSub < (cursor += barFrac)) {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail } = barLane({
          ctx, p, chi, i, u1, u2, u3, g1, g2, useColumn, hzColdGmc, densScale,
          tauScale, dustStr, x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr,
          detail,
        }));
      } else if (nuclearShare > 1e-4 && uSub < (cursor += nuclearShare)) {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
          nuclear } = nuclearLane({
          ctx, chi, i, u1, u2, u3, g1, g2, useColumn, hzColdGmc, densScale,
          tauScale, dustStr, x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr,
          detail, gradient, nuclear,
        }));
      } else if (armShare > 1e-4 && uSub < (cursor += armShare)) {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
          midplane, shock } = spiralDust({
          ctx, p, chi, i, u1, u2, u3, g1, g2, useColumn, hzDust, hzColdGmc,
          densScale, tauScale, dustStr, uSub, cursor, armShare, x, y, z, sx,
          sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient, midplane, shock,
        }));
      } else {
        ({ x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
          midplane, diffuse } = coldCloud({
          ctx, p, chi, seed, i, id, u1, u2, u3, g1, g2, useColumn, hzColdGmc,
          densScale, tauScale, dustStr, x, y, z, sx, sy, sz, q, tauV0, logUmin,
          gammaPdr, detail, gradient, midplane, diffuse,
        }));
      }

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
            diffuse = false;
            const dNorm = rEll / rHarm;
            if (i % 10 < 7) {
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
              const cavFade = 0.1 + 0.9 * smoothstep01(0.52, 0.98, dNorm);
              tauV0 *= 1.0 - bubGate * (1.0 - cavFade);
            }
            break;
          }
        }
      }
    }

    const entrance = exactBudgetMode ? 1 : Math.max(0, Math.min(nEff - i, 1));
    const redistribute = useColumn && (midplane !== undefined || nuclear);
    let qPah: number, logUClamped: number, irWeight: number;
    if (useColumn) {
      let mass = tauV0 * columnArea(sx, sy, sz);
      const radius = Math.hypot(x, y);
      if (redistribute) discBudget += entrance * mass;
      else fixedBudget += entrance * mass;
      if (nuclear) mass *= 1.5;
      if (midplane !== undefined) {
        mass *= diffuse ? 0.31 * Math.exp(2.1 * radius) : Math.exp(1.25 * Math.min(radius, 2.2));
        const size = randF32(seed, STREAM_PHOTO_DUST, id, 8);
        const height = boxMullerF32(
          randF32(seed, STREAM_PHOTO_DUST, id, 9),
          randF32(seed, STREAM_PHOTO_DUST, id, 10),
        );
        const layerHeight = diffuse ? 1.2 * coldHeight : coldHeight;
        sz = layerHeight * (diffuse ? 0.95 : Math.min(0.85, (0.38 + 0.38 * size) * densScale));
        z = midplane + height * Math.sqrt(layerHeight ** 2 - sz ** 2);
        mass *= gmcColumn(seed, x, y, z);
        mass *= 1 - warpTaper * smoothstep01(1.25, 1.8, radius);
      }
      if (redistribute) discMass += entrance * mass;
  
      if (diffuse) {
        const angle = Math.PI * randF32(seed, STREAM_PHOTO_DUST, id, 18);
        q = quatFromTangentAndNormal(Math.cos(angle), Math.sin(angle), 0);
        sy = Math.min(sx, 3.25 * sz);
      }
      if (shock) sy *= 0.8;
      sx = Math.max(sx, sz / 4);
      sy = Math.max(sy, sz / 4);
      const limit = 4 * Math.min(sx, sy, sz);
      sx = Math.min(sx, limit);
      sy = Math.min(sy, limit);
      tauV0 = mass / columnArea(sx, sy, sz);
      const rSph = Math.hypot(x, y, z);
      qPah = Math.min(Math.max(0.02 - 0.003 * rSph + (u3 - 0.5) * 0.012, 0.006), 0.045);
      logUClamped = Math.min(Math.max(logUmin - gradient * radius, -0.85), 1.35);
      irWeight = mass * Math.exp(-1.45 * rSph) * (1.0 + 0.65 * Math.max(logUClamped, 0));
      if (redistribute) discIR += entrance * irWeight;
      else otherIR += entrance * irWeight;
    } else {
      ({ qPah, logUClamped, irWeight } = planarDustLight(Math.hypot(x, y, z), u3, logUmin, tauV0, sx, sy));
      otherIR += entrance * irWeight;
    }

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

  if (useColumn && ctx.gas) {
    const { nearby, splats, diagnostics } = emitGasFieldDust(ctx.gas, nActive, gActivate);
    ctx.gas.catalogue = diagnostics;
    if ((ctx.params.localBubble ?? 0) > 0) ctx.gas.solarLayer = solarLayer(ctx.gas);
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
      const holes = randF32(seed, STREAM_PHOTO_DUST, rank, 44);
      const exposed = (.1 + 6 * holes ** 5) / (1 + .28 * s.tau);
      const field = exposed * (.42 + 3 * uv[rank]! / (1 + uv[rank]!));
      const heating = Math.log10(1 + field);
      const u = Math.max(priors.heatFloor, priors.heatCentre - priors.heatGradient * r) + heating;
      const ir = s.tau * columnArea(s.sx, s.sy, s.sz) * Math.exp(-priors.heatDecay * r)
        * (1 + priors.heatBoost * Math.max(u, 0)) * (.65 + field);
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

  writeDust(
    writer, scratch, absorbedBolLum1e6Lsun, nActive, nEff, exactBudgetMode, useColumn,
    discMass, discBudget, discIR, otherIR,
  );
  return 2 * Math.PI * (discBudget + fixedBudget);
}
