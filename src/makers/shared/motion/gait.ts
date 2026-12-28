import { TAU, clamp, dcos, dpow, dsin, frac, mix, smoothStep } from './det';
import { froudeGait, legPhaseLag, stancePush } from './law.twin';
import type { CompiledBody } from './record';

export interface GaitState {
  speedMps: number;
  froude: number;
  strideM: number;
  frequencyHz: number;
  duty: number;
  runShare: number;
  gallopShare: number;
  standingShare: number;
  legLags: readonly number[];
  name: string;
}

export interface ComSway {
  offsetM: [number, number, number];
  tiltRad: [rollX: number, pitchY: number];
}

// source: Alexander & Jayes 1983, J. Zool. 201:135; Wilson 1966, Ann. Rev. Entomol. 11:103.
export function gaitForSpeed(body: CompiledBody, speedMps: number, gravityMps2: number, customLags?: readonly number[]): GaitState {
  const g = Math.max(0.05, gravityMps2);
  const h = Math.max(0.02, body.hipHeightM);
  const v = Math.max(0, speedMps);
  const legs = body.legs;
  if (!legs.length || legs.every(l => l.chain.lander)) {
    return {
      speedMps: v,
      froude: 0,
      strideM: body.legs.length ? h : body.legFreeStrideM,
      frequencyHz: 0,
      duty: 1,
      runShare: 0,
      gallopShare: 0,
      standingShare: 1,
      legLags: legs.map(() => 0),
      name: 'planted',
    };
  }

  // source: Hutchinson et al. 2006, J. Exp. Biol. 209:3812: elephants keep a duty of 0.5 and more at every speed.
  const weightN = body.totalMassKg * g;
  const stout = smoothStep(400 * 9.81, 4000 * 9.81, weightN);
  const minCruise = 0.12 * Math.sqrt(g * h);
  const vEff = Math.max(v, minCruise);
  const raw = froudeGait(vEff, h, g, body.canGallop && stout < 0.45 ? 1 : 0);
  const froude = (v * v) / (g * h);
  let strideM = raw[1]!;
  let duty = mix(raw[2]!, Math.max(raw[2]!, 0.56), stout);
  let runShare = raw[3]! * (1 - stout);
  const gallopShare = raw[4]! * (1 - stout);

  if (legs.length === 1) {
    runShare = 1;
    duty = Math.min(duty, 0.42);
  }

  const maxSpanM = Math.min(...legs.map(l => {
    const vert = Math.abs(l.restHipM[2] - l.restFootM[2]);
    const lat = Math.abs(l.restHipM[1] - l.restFootM[1]);
    const horiz = Math.sqrt(Math.max(0, 0.8836 * l.totalReachM * l.totalReachM - vert * vert - lat * lat));
    return Math.max(0.12 * h, Math.min(0.62 * h, horiz));
  }));

  let rowLimitM = Infinity;
  if (body.legPairCount > 2) {
    const rowXs: number[] = [];
    for (let p = 0; p < body.legPairCount; p++) {
      const inPair = legs.filter(l => l.chain.pair === p);
      if (inPair.length) rowXs.push(inPair.reduce((s, l) => s + l.restFootM[0], 0) / inPair.length);
    }
    rowXs.sort((a, b) => a - b);
    let minGap = Infinity;
    for (let i = 1; i < rowXs.length; i++) minGap = Math.min(minGap, rowXs[i]! - rowXs[i - 1]!);
    if (Number.isFinite(minGap)) {
      rowLimitM = mix(1.2, 0.92, clamp(body.legPairCount / 8, 0, 1)) * minGap;
    }
  }

  const maxStanceM = Math.min(1.85 * maxSpanM, rowLimitM);
  const stanceSweepM = duty * strideM;
  if (stanceSweepM > maxStanceM && stanceSweepM > 1e-6) {
    const ratio = maxStanceM / stanceSweepM;
    duty = clamp(duty * dpow(ratio, 0.7 * runShare), 0.16, 0.85);
    strideM = Math.min(strideM, maxStanceM / duty);
  }

  const standingShare = 1 - clamp(v / minCruise, 0, 1);
  duty = mix(duty, 1, standingShare);

  const frequencyHz = v < 1e-5 ? 0 : v / Math.max(strideM, 1e-4);
  const legLags = legs.map((leg, i) => {
    if (customLags && customLags[i] !== undefined) return customLags[i]!;
    if (legs.length === 1) return 0;
    const samePair = legs.filter(l => l.chain.pair === leg.chain.pair);
    if (samePair.length > 2) {
      const idx = samePair.indexOf(leg);
      return leg.chain.pair * (1 - duty) + idx / samePair.length;
    }
    return legPhaseLag(leg.chain.pair, body.legPairCount, leg.chain.side, duty, runShare, gallopShare);
  });

  const name = describeGait(v, minCruise, legs.length, body.legPairCount, duty, runShare, gallopShare);
  return { speedMps: v, froude, strideM, frequencyHz, duty, runShare, gallopShare, standingShare, legLags, name };
}

function describeGait(
  speedMps: number,
  minCruise: number,
  legCount: number,
  pairCount: number,
  duty: number,
  runShare: number,
  gallopShare: number,
): string {
  if (speedMps < 0.05 * minCruise) return 'stand';
  if (legCount === 1) return 'hop';
  if (pairCount <= 1) return duty > 0.5 ? 'biped walk' : 'biped run';
  if (pairCount === 2) {
    if (gallopShare > 0.5) return 'gallop';
    if (runShare > 0.5) return 'trot';
    return 'walk';
  }
  return Math.abs((1 - duty) - 0.5) < 0.1 ? 'tripod' : 'metachronal wave';
}

// source: inverted-pendulum horizontal response 1 / (1 + w^2 h / g) and vertical force harmonic sum (src/makers/life/fauna/rust/src/go/gait.rs).
export function comSwayAtPhase(
  body: CompiledBody,
  gait: GaitState,
  stridePhase: number,
  gravityMps2: number,
): ComSway {
  const legs = body.legs;
  if (!legs.length || gait.speedMps < 1e-4 || gait.frequencyHz < 1e-3) {
    return { offsetM: [0, 0, 0], tiltRad: [0, 0] };
  }
  const samples = 16;
  const h = Math.max(0.05, body.hipHeightM);
  const g = Math.max(0.05, gravityMps2);
  let meanLoad = 0;
  const copX = new Float64Array(samples);
  const copY = new Float64Array(samples);
  const totalF = new Float64Array(samples);
  let prevX = 0, prevY = 0;

  for (let n = 0; n < samples; n++) {
    const p = n / samples;
    let lSum = 0, wx = 0, wy = 0;
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i]!;
      const u = frac(p - gait.legLags[i]!) / gait.duty;
      if (u >= 0 && u < 1) {
        const b = stancePush(u, gait.runShare) * (leg.weightShare / gait.duty);
        const footX = (leg.restFootM[0] - body.comRestM[0]) + (0.5 - u) * gait.duty * gait.strideM;
        const footY = leg.restFootM[1] - body.comRestM[1];
        lSum += b;
        wx += b * footX;
        wy += b * footY;
      }
    }
    if (lSum > 1e-5) {
      prevX = wx / lSum;
      prevY = wy / lSum;
    }
    copX[n] = prevX;
    copY[n] = prevY;
    totalF[n] = lSum;
    meanLoad += lSum / samples;
  }

  let dx = 0, dy = 0, dz = 0;
  for (let wave = 1; wave <= 2; wave++) {
    let cx = 0, sx = 0, cy = 0, sy = 0, cz = 0, sz = 0;
    const scale = 2 / samples;
    for (let n = 0; n < samples; n++) {
      const ang = (TAU * n * wave) / samples;
      const ca = dcos(ang), sa = dsin(ang);
      cx += copX[n]! * ca * scale; sx += copX[n]! * sa * scale;
      cy += copY[n]! * ca * scale; sy += copY[n]! * sa * scale;
      const relZ = totalF[n]! / Math.max(meanLoad, 1e-4);
      cz += relZ * ca * scale; sz += relZ * sa * scale;
    }
    const omega = Math.max(0.5, TAU * gait.frequencyHz * wave);
    const omega2 = omega * omega;
    const gainXY = 1 / (1 + (omega2 * h) / g);
    const gainZ = -g / Math.max(omega2, TAU * TAU * 0.64);
    const nowAng = TAU * frac(stridePhase) * wave;
    const cn = dcos(nowAng), sn = dsin(nowAng);
    dx += gainXY * (cx * cn + sx * sn);
    dy += gainXY * (cy * cn + sy * sn);
    dz += gainZ * (cz * cn + sz * sn);
  }

  const moveBlend = smoothStep(0, 0.25 * Math.sqrt(g * h), gait.speedMps);
  const clampSoft = (val: number, lim: number) => clamp(val, -lim, lim);
  const ox = clampSoft(dx, 0.05 * h) * moveBlend;
  const oy = clampSoft(dy, 0.08 * h) * moveBlend;
  const oz = clampSoft(dz, 0.06 * h) * moveBlend;
  return {
    offsetM: [ox, oy, oz],
    tiltRad: [clampSoft(-oy / h, 0.12) * 0.5, clampSoft(-ox / h, 0.1) * 0.4],
  };
}

export function easyCruiseSpeedMps(body: CompiledBody, gravityMps2: number): number {
  const g = Math.max(0.05, gravityMps2);
  if (!body.legs.length) return 0.9 * dpow(Math.max(1e-3, body.totalMassKg), 0.17);
  // source: Alexander 1989, Physiol. Rev. 69:1199: animals walk at ease near Froude 0.2.
  return Math.sqrt(0.2 * g * Math.max(0.04, body.hipHeightM));
}
