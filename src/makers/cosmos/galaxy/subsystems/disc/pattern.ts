import { MILKY_WAY } from '../../catalogue/milky-way';
import { unevenArms, unevenParams, unevenWarp } from '../../physics/gas/flow/uneven';
import { galaxyInput, USE_D1_DUST, USE_GAS_FIELD, USE_GALAXY_POTENTIAL } from '../../physics/galaxy-model';
import { GalaxyPotential } from '../../physics/potential';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { risingRamp as smoothstep01 } from '../../../../../core/math/smooth';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { params as gasPriors } from '../../physics/data/params';
import type { ProceduralGalaxyParams } from '../../types';
import {
  type ArmVariation,
  type SpurVariation,
  type ArmBranchVariation,
  type SuperbubbleCavity,
  type FlocWavelet,
  BAR_TIP_R,
  type GalaxyStructureContext,
  evalSpiralKinematics,
  spiralArmAngleAtR,
} from '../disc-pattern';
import { boxMullerF32 } from './rotation';
import { corrugation } from './warp';
import { spurCurve } from './spurs';

export function discPotential(params: ProceduralGalaxyParams) {
  const equilibrium = !params.collisionalRing && !params.polarRing && !params.ramPressure;
  return new GalaxyPotential(galaxyInput(params, equilibrium && USE_GAS_FIELD));
}

export function discPattern(given: ProceduralGalaxyParams, patternOnly = false): { ctx: GalaxyStructureContext; model: GalaxyPotential } {
  const params = unevenParams(given);
  const seed = params.seed >>> 0;
  const armsEff = params.unrestricted
    ? Math.max(0, Math.ceil(params.arms))
    : Math.min(Math.max(0, Math.ceil(params.arms)), 8);
  const winding: 1 | -1 = (params.winding ?? 1) < 0 ? -1 : 1;
  const hand = params.hand ?? 1;
  const model = discPotential(params);
  const potential = USE_GALAXY_POTENTIAL ? model : null;
  const requested = Math.min(Math.max(params.pitchDeg, 4.5), 58) * Math.PI / 180;
  const pitchRad = params.pitchOffsetDeg !== undefined ? model.pitchRad : potential?.pitchRad ?? (model.profiles ? .8 * requested + .2 * model.pitchRad : requested);
  const tanPitch = Math.tan(pitchRad);

  const floccClamped = Math.min(Math.max(params.flocc, 0.0), 1.0);
  const baseVary = params.vary !== undefined ? Math.min(Math.max(params.vary, 0.0), 1.5) : 0.42;
  const vary = params.scaffoldOnly
    ? 0.0
    : Math.min(baseVary * (0.68 + 0.75 * floccClamped) + 0.34 * floccClamped, 1.55);

  const wBar = smoothstep01(0.0, 0.65, params.bar);
  const armAct = params.armStrength * smoothstep01(0, 1, params.arms);
  const wEllip = smoothstep01(0.58, 0.86, params.bulge) * (1.0 - smoothstep01(0.0, 0.28, armAct));
  const wFlocc = params.scaffoldOnly ? 0.0 : smoothstep01(0.45, 0.90, floccClamped);

  const { cr, ilr, olr } = model.resonances;
  const scale = model.kpcPerUnit;
  const rings = potential && cr.length && ilr.length && olr.length ? {
    x2: ilr[ilr.length - 1]! / scale, inner: cr[0]! / scale, outer: olr[0]! / scale,
  } : null;
  const rCoreRot = Math.max(0.14, 0.32 - 0.14 * Math.min(params.bulge, 1.0));
  const rBarTipFull = Math.max(params.barLen, 0.25) * BAR_TIP_R;
  const freeCr = 3 * SCENE_RD + .2 * floccClamped;
  const legacyCr = freeCr + wBar * (Math.max(1.28 * rBarTipFull, 4 * SCENE_RD) - freeCr);
  const time = params.stellarTimeMyr ?? 0;
  const shear = model.sample('gamma', 2 * model.rd);
  const rCorotation = potential
    ? potential.findResonances(potential.omegaSpiral).cr[0]! / scale
    : legacyCr;
  const omegaPattern = potential?.omegaSpiral ?? 1.0 / Math.hypot(rCorotation, rCoreRot);

  const arms: ArmVariation[] = [];
  const nA = Math.max(1, armsEff);
  let basePitchMult = 1.0;
  for (let k = 0; k < nA; k++) {
    const idx = 100 + k;
    const g0 = boxMullerF32(
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 0),
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 1),
    );
    if (k === 0) basePitchMult = 1 + 0.09 * vary * g0;
    const pm = k === 0 ? basePitchMult : basePitchMult * (1 + 0.11 * vary * g0);
    const amp = 1.0 - 0.25 * Math.min(vary, 1.0) * randF32(seed, STREAM_PHOTO_VARIATION, idx, 2);
    const gPh = boxMullerF32(
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 3),
      randF32(seed, STREAM_PHOTO_VARIATION, idx, 4),
    );
    const phase = 0.14 * vary * gPh;
    const rMax = 2.95 + 1.35 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 5);
    const wiggleAmp = 0.15 * vary * randF32(seed, STREAM_PHOTO_VARIATION, idx, 6);
    const wiggleFreq = 1.6 + 2.2 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 7);
    const wigglePhase = 2 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 8);
    const beat = wigglePhase + time * (.012 + .006 * gPh);
    const wave = Math.sqrt(vary) * (1 + .42 * smoothstep01(.3, .7, vary)) * (.8 + .2 * shear) * (.75 + .25 * Math.cos(beat));
    arms.push({ pitchMult: pm, amp: amp * smoothstep01(k,k+1,params.arms),
      phase, rMax, wiggleAmp, wiggleFreq, wigglePhase, wave, beat });
  }

  unevenArms(params, arms, tanPitch);

  // Quasi-periodic Poisson-clustered Kim & Ostriker (2002, 2006) magneto-Jeans sheared feathers (30-55 deg to arm!)
  const rBarMin = 0.18 * (1.0 - wBar) + wBar * (rBarTipFull + 0.04);
  const rSpurMax = Math.max(rBarMin + 0.45, Math.min(rCorotation * 0.96, 3.05));
  const spurs: SpurVariation[] = [];
  const spursPerArm = 24;
  const nSpurs = params.scaffoldOnly ? 0 : Math.min(96, armsEff * spursPerArm);
  const armPitchDeg = (Math.atan(tanPitch) * 180) / Math.PI;
  for (let s = 0; s < nSpurs; s++) {
    const idx = 300 + s;
    const armIdx = Math.floor(s / spursPerArm);
    const jInArm = s % spursPerArm;
    const nInArm = spursPerArm;
    const clusterWarp = 0.075 * Math.sin(2.7 * jInArm + (seed % 37) * 0.21);
    const uJ = Math.min(
      Math.max(
        (jInArm + 0.5 + 0.92 * (randF32(seed, STREAM_PHOTO_VARIATION, idx, 0) - 0.5)) / nInArm + clusterWarp,
        0.015,
      ),
      0.985,
    );
    const r0 = rBarMin * Math.pow(rSpurMax / Math.max(rBarMin, 0.14), uJ);
    const deltaLaunchDeg = 34.0 + 20.0 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 1);
    const launchDeg = Math.min(armPitchDeg + deltaLaunchDeg, 74.0);
    const uLen = randF32(seed, STREAM_PHOTO_VARIATION, idx, 2);
    spurs.push({
      armIdx,
      r0,
      length: (0.20 + 0.56 * Math.pow(uLen, 1.28)) * (0.72 + 0.22 * r0),
      launchTanPitch: Math.tan((launchDeg * Math.PI) / 180),
      shearFactor: 0.48 + 0.45 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 3),
      amp: arms[armIdx]!.amp * (.62 + .38 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 4)),
      meanderPhase: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 5),
    });
  }

  const armBranches: ArmBranchVariation[] = [];
  if (armsEff && !params.scaffoldOnly) {
    const nBranches = Math.min(8, armsEff * 2);
    for (let b = 0; b < nBranches; b++) {
      const idx = 520 + b;
      const parentArmIdx = Math.floor(b / 2);
      const rFork = Math.max(rBarMin + 0.35, 0.95 + 0.85 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 0));
      const branchDeltaDeg = 8.5 + 8.5 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 1);
      const branchPitchRad = Math.min(((armPitchDeg + branchDeltaDeg) * Math.PI) / 180, 1.15);
      armBranches.push({
        parentArmIdx,
        rFork,
        rMax: Math.min(rFork + 0.95 + 0.75 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 2), 3.35),
        tanPitchBranch: Math.tan(branchPitchRad),
        amp: arms[parentArmIdx]!.amp * (.48 + .24 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 3)),
        wigglePhase: 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 4),
      });
    }
  }

  // 96-wavelet Swing-Amplified flocculent fleece (Julian & Toomre 1966 / NGC 4414)
  const flocWavelets: FlocWavelet[] = [];
  if (!params.scaffoldOnly) {
    for (let w = 0; w < 96; w++) {
      const idx = 700 + w;
      const uR = randF32(seed, STREAM_PHOTO_VARIATION, idx, 0);
      const r0 = 0.24 + 2.95 * Math.pow(uR, 0.78);
      flocWavelets.push({
        r0,
        phi0: hand * 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, idx, 1) - winding * time * .023 / (.35 + r0),
        dPhiHalf: (0.16 + 0.36 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 2)) / Math.sqrt(Math.max(r0, 0.35)),
        sigR: 0.052 + 0.036 * r0,
        tanPitchLocal: Math.max(0.14, tanPitch * (0.75 + 0.55 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 3))),
        amp: 0.55 + 0.45 * randF32(seed, STREAM_PHOTO_VARIATION, idx, 4),
      });
    }
  }

  const ctxObj: GalaxyStructureContext = {
    useDustColumn: USE_D1_DUST || !!model.profiles || USE_GALAXY_POTENTIAL,
    gas: null,
    equilibriumGas: !!model.profiles,
    ...(model.profiles?.ring ? { warpStart: MILKY_WAY.warp.startKpc / scale, warpLimit: MILKY_WAY.warp.limit }
      : model.profiles ? { warpStart: model.profiles.r25 / scale } : {}),
    ...unevenWarp(params, winding),
    units: { kpcPerUnit: scale, m200Solar: model.halo.m200 },
    potential,
    rings,
    params,
    armsEff,
    winding,
    hand,
    tanPitch,
    barAngleRad: (params.barAngleDeg * Math.PI) / 180,
    warpAngleRad: ((params.warpAngleDeg ?? 25) * Math.PI) / 180,
    ramAngleRad: ((params.ramAngleDeg ?? 135) * Math.PI) / 180,
    wBar,
    wEllip,
    wFlocc,
    rCoreRot,
    rCorotation,
    omegaPattern,
    arms,
    spurs,
    armBranches,
    flocWavelets,
    sfComplexes: [],
    superbubbles: [],
    corrugation: corrugation(seed, model.profiles ? gasPriors.corrugationPc : 0, gasPriors.corrugationKpc, hand),
    anchors: [],
  };

  for (const sp of spurs) {
    sp.launch = spiralArmAngleAtR(ctxObj, sp.armIdx, sp.r0);
    sp.kinematics = evalSpiralKinematics(ctxObj, sp.r0);
    sp.curve = spurCurve(ctxObj, sp);
  }
  for (const br of armBranches) br.forkPhase = spiralArmAngleAtR(ctxObj, br.parentArmIdx, br.rFork);

  if (patternOnly) return { ctx: ctxObj, model };
  if (!params.scaffoldOnly) {
    const n = 55 + Math.floor(76 * randF32(seed, STREAM_PHOTO_VARIATION, 1199, 0));
    const tier2Centers = [];
    const hubs = ctxObj.sfComplexes;
    const m = Math.max(1, Math.min(params.arms, armsEff));
    const m0 = Math.floor(m);
    const blend = smoothstep01(m0, m0 + 1, m);
    const strength = smoothstep01(0, 1, params.arms) * smoothstep01(0, .6, params.armStrength);
    for (let g = 0; g < n; g++) {
      const u = (lane: number) => randF32(seed, STREAM_PHOTO_VARIATION, 1200 + g, lane);
      const k = Math.floor(u(0) * m0);
      const next = Math.min(arms.length - 1, Math.floor(u(0) * (m0 + 1)));
      const scattered = u(4) < .34;
      const site = (r: number, forming: boolean) => {
        const kin = evalSpiralKinematics(ctxObj, r);
        const arm = spiralArmAngleAtR(ctxObj, k, r);
        const target = arm + blend * (spiralArmAngleAtR(ctxObj, next, r) - arm);
        const fragment = flocWavelets[g % flocWavelets.length]!;
        const mix = scattered ? wFlocc : 0;
        const radius = r + mix * (fragment.r0 - r);
        const capture = strength * kin.shockGate * (1 - .65 * smoothstep01(1, 2.1, r));
        const locked = forming ? smoothstep01(0, .35, capture - .85 * u(14)) : strength;
        const phi = (1 - locked) * hand * 2 * Math.PI * u(forming ? 15 : 0) +
          locked * ((1 - mix) * (target + kin.dustPhaseRad) + mix * fragment.phi0);
        const tang = phi + winding * (Math.PI / 2 - pitchRad);
        const width = (.026 + .032 * radius) * (.6 + .8 * u(5));
        return { radius, phi, tang, width, shock: kin.shockGate };
      };
      const past = site(.18 + 2.78 * u(1) ** .87, false);
      tier2Centers.push({x: past.radius * Math.cos(past.phi), y: past.radius * Math.sin(past.phi),
        r: past.radius, r2: past.width, tang: past.tang});
      const draw = -.51 * Math.log(Math.max(1e-8, u(1) * u(13)));
      const r = .12 + 3 * Math.tanh(draw / 3);
      const { radius, phi, tang, width, shock } = site(r, true);
      const mass = Math.exp(3.4 * u(2) - .62 * radius) * (.4 + .6 * shock);
      const children = 2 + Math.floor(4 * u(6));
      for (let j = 0; j < children; j++) {
        const id = 2000 + 6 * g + j;
        const along = width * (randF32(seed, STREAM_PHOTO_VARIATION, id, 0) - .5) * 3;
        const across = width * (randF32(seed, STREAM_PHOTO_VARIATION, id, 1) - .5);
        const rShock = Math.max(.08, radius + along * Math.sin(pitchRad) + across);
        hubs.push({rShock, phiShock: phi + winding * along * Math.cos(pitchRad) / radius,
          tangentAngle: tang, radius: width * .45, gmaScale: width, armIdx: k,
          isSpurOrBranch: scattered, massWeight: mass * (.2 + u(7 + j))});
      }
    }

    const bubbles: SuperbubbleCavity[] = [];
    const nActiveBub = Math.min(42, tier2Centers.length);
    for (let b = 0; b < nActiveBub; b++) {
      const tc = tier2Centers[b]!;
      const bId = 3100 + b;
      const kinB = evalSpiralKinematics(ctxObj, tc.r);
      const uAge = randF32(seed, STREAM_PHOTO_VARIATION, bId, 0);
      const driftPhi = kinB.driftPerUnitTime * (0.26 + 0.52 * uAge);
      const phiB = Math.atan2(tc.y, tc.x) + driftPhi;
      bubbles.push({
        x: tc.r * Math.cos(phiB),
        y: tc.r * Math.sin(phiB),
        radius: Math.min(Math.max(tc.r2 * (0.85 + 1.15 * uAge), 0.034), 0.13),
        harmA2: 0.16 + 0.14 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 1),
        harmP2: hand * 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 2),
        harmA3: 0.10 + 0.12 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 3),
        harmP3: hand * 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 4),
        aspect: 1.15 + 0.45 * uAge,
        angleRad: tc.tang,
      });
    }
    for (let b = 0; b < 22; b++) {
      const bId = 3200 + b;
      const rRel = 0.36 + 2.05 * Math.pow(randF32(seed, STREAM_PHOTO_VARIATION, bId, 0), 0.85);
      const phiRel = hand * 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 1);
      bubbles.push({
        x: rRel * Math.cos(phiRel),
        y: rRel * Math.sin(phiRel),
        radius: 0.062 + 0.115 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 2),
        harmA2: 0.20 + 0.14 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 3),
        harmP2: hand * 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 4),
        harmA3: 0.12 + 0.10 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 5),
        harmP3: hand * 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, bId, 6),
        aspect: 1.45 + 0.45 * randF32(seed, STREAM_PHOTO_VARIATION, bId, 7),
        angleRad: phiRel + winding * (Math.PI * 0.5 - 0.55),
      });
    }
    ctxObj.superbubbles = bubbles;
  }

  return { ctx: ctxObj, model };
}
