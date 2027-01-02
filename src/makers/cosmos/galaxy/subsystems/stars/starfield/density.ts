import * as det from '../../../../../../core/math/det';
import { barRelative } from '../../../physics/stellar/bar';
import { BAR_Q } from '../../../physics/stellar/bar.twin';
import { LOCAL_DUST_RD_RATIO, SCENE_RD } from '../../../../../../core/physics/dynamics/units';
import { evalBarSweptGap, smoothstep01, type GalaxyStructureContext } from '../../galaxy-field';
import { evalSpiralResponse } from '../../disc/stellar-response';
import { evalDiscWarpZ } from '../../disc/warp';

export function discDensity(ctx: GalaxyStructureContext, x: number, y: number, z: number, column?: ReturnType<typeof evalSpiralResponse>) {
  const p = ctx.params;
  const rCyl = det.hypot(x, y);
  const phi = det.atan2(y, x);
  const zWarp = evalDiscWarpZ(ctx, rCyl, phi);
  const dz = z - zWarp;

  const rEff = Math.max(p.bulgeSize * (1.0 + 0.45 * ctx.wEllip), 0.06);
  const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
  const cB = det.cos(ctx.barAngleRad);
  const sB = det.sin(ctx.barAngleRad);
  const lx = cB * x + sB * y;
  const ly = -sB * x + cB * y;
  const rSph = p.prolate
    ? det.hypot(lx, ly / qFlat, z / (qFlat * 0.96))
    : det.hypot(lx, ly / 0.93, z / qFlat);
  const bulgeD =
    p.bulge *
    2.35 *
    det.exp(-2.05 * det.pow(rSph / rEff, 1.0 / Math.max(Math.min(p.sersicN, 4.5) * 0.55, 0.85)));

  let discD = 0;
  let sfFrac = 0;
  const qRad = p.quenchRadius ?? 0;
  const qAct = smoothstep01(0.0, 0.22, qRad);
  const qGate = 1.0 - qAct * (1.0 - 1.0 / (1.0 + det.exp(-(rCyl - qRad) / 0.16)));
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.2);

  if (ctx.wEllip < 0.98 && rCyl < 5.2) {
    const hz = Math.max(p.thick * 0.68, 0.015);
    const vert = det.exp(-Math.abs(dz) / hz);
    const dustRadial = ctx.gas ? 0 : det.exp(-rCyl / (LOCAL_DUST_RD_RATIO * SCENE_RD));
    const radial = ctx.potential || ctx.gas ? det.exp(-rCyl / SCENE_RD) : dustRadial;
    const sp = column ?? evalSpiralResponse(ctx, rCyl, phi, 0);
    const barGap = evalBarSweptGap(ctx, x, y);
    const armMod =
      1.0 - 0.55 * p.armStrength + p.armStrength * (2.6 * sp.ridge + 0.85 * sp.spurRidge);
    discD = (1.0 - p.bulge) * (1.0 - ctx.wEllip) * radial * vert * Math.max(armMod, 0.18) * barGap;

    const bLen = Math.max(p.barLen, 0.25);
    const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
    const halfWidth = ctx.rings ? Math.max(bLen, 1.7 * aX2) : bLen;
    if (p.bar > 1e-3 && Math.abs(lx) < bLen * 1.08 && Math.abs(ly) < halfWidth) {
      const barEnv =
        p.bar *
        0.95 *
        barRelative(lx / bLen, ly / bLen, p.barWidth ?? BAR_Q) *
        det.exp(-Math.abs(dz) / (hz * 1.25));
      discD += barEnv * (1.0 - p.bulge);

      const bX2 = 0.76 * aX2;
      const rX2 = det.hypot(lx / Math.max(bX2, 0.02), ly / Math.max(aX2, 0.02));
      const dNuc = p.bar * det.exp(-det.whole((rX2 - 1.0) / 0.22, 2)) * det.exp(-Math.abs(dz) / (hz * 0.7));
      discD += 1.35 * dNuc;
      sfFrac = Math.max(sfFrac, Math.min(1.0, 0.85 * dNuc * knotsCont * qGate));
    }

    sfFrac = Math.max(
      sfFrac,
      Math.min(1.0, (0.14 + 0.86 * Math.max(sp.ridge, sp.spurRidge * 0.72)) * knotsCont * qGate * barGap),
    );
  }

  if (ctx.wEllip > 0.02 && p.dust > 1e-3) {
    const laneTilt = p.prolate ? 1.34 : 1.24 + 0.18 * Math.min(p.warpStrength ?? 0.35, 1.0);
    const ct = det.cos(laneTilt);
    const st = det.sin(laneTilt);
    const lyL = ct * y + st * z;
    const lzL = -st * y + ct * z;
    const rL = det.hypot(x, lyL);
    const phiL = det.atan2(lyL, x);
    if (rL < 1.75 * rEff) {
      const wAmp = 0.18 + 0.42 * (p.warpStrength ?? 0.35);
      const warpZ = wAmp * det.pow(rL / rEff, 1.38) * rEff * det.sin(phiL - 0.42);
      const dLane =
        ctx.wEllip *
        det.exp(-Math.abs(lzL - warpZ) / Math.max(0.032 * rEff, 0.008)) *
        det.exp(-det.whole((rL / rEff - 0.88) / 0.55, 2));
      sfFrac = Math.max(sfFrac, Math.min(1.0, 0.75 * dLane * knotsCont * qGate));
    }
  }

  const coll = p.collisionalRing ?? 0;
  if (coll > 1e-3) {
    const dRim = det.exp(-det.whole((rCyl - 2.38) / 0.16, 2)) * det.exp(-Math.abs(z) / 0.06);
    discD += dRim * 1.6 * coll;
    sfFrac = Math.max(sfFrac, dRim * 0.9 * coll);
  }
  const polar = p.polarRing ?? 0;
  if (polar > 1e-3) {
    const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
    const lyP = det.cos(tilt) * y + det.sin(tilt) * z;
    const lzP = -det.sin(tilt) * y + det.cos(tilt) * z;
    const rP = det.hypot(x, lyP);
    if (rP > 1.25 && rP < 2.6 && Math.abs(lzP) < 0.18) {
      const wP = polar * det.exp(-Math.abs(lzP) / 0.055);
      discD += 0.95 * wP;
      sfFrac = Math.max(sfFrac, 0.65 * wP * Math.max(knotsCont, 0.35));
    }
  }
  const sep = p.mergerSep ?? 0;
  if (sep > 1e-3) {
    const sepGate = smoothstep01(0.0, 0.45, sep);
    const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
    const cx = sep * det.cos(mAng);
    const cy = sep * det.sin(mAng);
    const cz = sep * 0.16 * det.sin(mAng * 1.5);
    const dComp = det.hypot(x - cx, y - cy, (z - cz) * 2.2);
    if (dComp < 2.2) {
      discD += 1.15 * sepGate * det.exp(-dComp / 0.75);
      sfFrac = Math.max(sfFrac, 0.65 * sepGate * det.exp(-dComp / 0.9));
    }
  }
  const ram = p.ramPressure ?? 0;
  if (ram > 1e-3) {
    const cRam = det.cos(ctx.ramAngleRad);
    const sRam = det.sin(ctx.ramAngleRad);
    const along = x * cRam + y * sRam;
    const lat = Math.abs(-x * sRam + y * cRam);
    if (along > 0.4 && along < 4.5 && lat < 1.25 && Math.abs(z + 0.14 * along) < 0.25) {
      const wWake = ram * det.exp(-0.35 * along) * det.exp(-lat * 1.2);
      discD += 0.55 * wWake;
      sfFrac = Math.max(sfFrac, 0.88 * wWake);
    }
  }

  return {
    totalDens: Math.min(bulgeD + discD, 4.2),
    bulgeDens: bulgeD * (4.2 / Math.max(4.2, bulgeD + discD)),
    sfFrac: Math.min(Math.max(sfFrac, 0), 1),
  };
}
