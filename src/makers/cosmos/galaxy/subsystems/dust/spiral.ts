import { barTipRadius, evalBarSweptGap, evalSpiralKinematics, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext } from '../galaxy-field';
import { evalArmBranchAngleAtR, evalFlocculentResponse } from '../disc/features';
import { quatFromTangentAndNormal, wrapAnglePi } from '../disc/rotation';
import { evalYoungMidplaneZ } from '../disc/warp';
import { evalSpurPoint } from '../disc/spurs';

export function spiralDust(input: {
  ctx: GalaxyStructureContext;
  p: GalaxyStructureContext['params'];
  chi: number;
  i: number;
  u1: number;
  u2: number;
  u3: number;
  g1: number;
  g2: number;
  useColumn: boolean;
  hzDust: number;
  hzColdGmc: number;
  densScale: number;
  tauScale: number;
  dustStr: number;
  uSub: number;
  cursor: number;
  armShare: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  q: [number, number, number, number];
  tauV0: number;
  logUmin: number;
  gammaPdr: number;
  detail: number;
  gradient: number;
  midplane: number | undefined;
  shock: boolean;
}) {
  const { ctx, p, chi, i, u1, u2, u3, g1, g2, useColumn, hzDust, hzColdGmc,
    densScale, tauScale, dustStr, uSub, cursor, armShare } = input;
  let { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
    midplane, shock } = input;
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
    const r = Math.max(
      0.16,
      fw.r0 * Math.exp(chi * dPhi * fw.tanPitchLocal) - 0.022 + g1 * fw.sigR * 0.48,
    );
    x = r * Math.cos(phi);
    y = r * Math.sin(phi);
    if (useColumn) midplane = evalYoungMidplaneZ(ctx, r, phi);
    else z = evalYoungMidplaneZ(ctx, r, phi) + g2 * hzDust * 0.62;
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
    if (useColumn) gradient = 0.16;
    else logUmin -= 0.16 * r;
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
    if (useColumn) midplane = evalYoungMidplaneZ(ctx, r, phi);
    else z = evalYoungMidplaneZ(ctx, r, phi) + g2 * hzDust * 0.58;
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
    if (useColumn) gradient = 0.15;
    else logUmin -= 0.15 * r;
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
    if (useColumn) midplane = evalYoungMidplaneZ(ctx, r, phi);
    else z = evalYoungMidplaneZ(ctx, r, phi) + g2 * hzColdGmc * 0.86;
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
    if (useColumn) gradient = 0.16;
    else logUmin -= 0.16 * r;
    gammaPdr = 0.16;
    detail = 1.46;
  } else {
    const rMin = 0.12 + ctx.wBar * (barTipRadius(ctx) - 0.12);
    const r = rMin + (3.32 - Math.min(rMin, 2.5)) * Math.pow(u1, 0.8);
    const armK = i % Math.max(1, ctx.armsEff);
    const kin = evalSpiralKinematics(ctx, r);
    const phiTarget = spiralArmAngleAtR(ctx, armK, r, kin.dustPhaseRad);
    const isRazorCore = i % 20 < 13;
    shock = true;
    const scatter =
      ((0.014 + 0.038 * p.flocc) / Math.max(ctx.armsEff * 0.5, 1)) * (1.8 - 0.8 * aBlend);
    const dPhiShock = isRazorCore
      ? -chi * Math.abs(g1) * scatter * 0.36 + g1 * scatter * 0.22
      : -chi * Math.abs(g1) * scatter * 0.72 + g1 * scatter * 0.38;
    const phiDisc = 2.0 * Math.PI * u2;
    const phi = phiDisc + aPos * wrapAnglePi(phiTarget + dPhiShock - phiDisc);
    x = r * Math.cos(phi);
    y = r * Math.sin(phi);
    if (useColumn) midplane = evalYoungMidplaneZ(ctx, r, phi);
    else z = evalYoungMidplaneZ(ctx, r, phi) + g2 * hzColdGmc * (isRazorCore ? 0.76 : 0.96);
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
    if (useColumn) gradient = 0.18;
    else logUmin -= 0.18 * r;
    gammaPdr = isRazorCore ? 0.22 : 0.17;
    detail = isRazorCore ? 1.5 : 1.4;
  }
  return { x, y, z, sx, sy, sz, q, tauV0, logUmin, gammaPdr, detail, gradient,
    midplane, shock };
}
