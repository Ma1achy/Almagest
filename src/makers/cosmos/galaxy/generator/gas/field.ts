// source: commit f69cebb74
import * as det from '../../../../../core/math/det';
import { params as p } from '../params';
import type { GalaxyPotential } from '../../physics/potential';
import { bins, normalise, ringAngle, turn } from '../../physics/gas/structure/azimuth';
import { spiralRing } from '../../physics/gas/structure/spiral';
import { armShock, ringProfile } from '../../physics/gas/structure/rings';
import { distributeGas, compressGas } from '../../physics/gas/structure/mixture';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../universe/stream/names';
import { barRow, barSense } from '../../physics/gas/flow/bar-row';
import { gaussian, barWeight } from '../../physics/gas/flow/profile.twin';
import { type BarFlow } from '../../physics/gas/flow/bar';
import { type GasProfiles } from '../../physics/gas/profiles';
import { evalSpiralKinematics, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext } from '../../subsystems/disc-pattern';
import { ringSpurs } from '../../subsystems/disc/spurs';
import { evalFlocculentResponse } from '../../subsystems/disc/features';

export function barFront(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number) {
  const length = Math.max(ctx.params.barLen, p.barMinimum);
  if (!flow || !ctx.wBar || flow.ridge.length < 2 || sceneR >= length) return { front: 0, centre: 0 };
  const at = sceneR * flow.length / length, ridge = flow.ridge;
  let k = -1;
  for (let j = 1; j < ridge.length; j++) {
    const a = ridge[j - 1]!.r, b = ridge[j]!.r;
    if ((at - a) * (at - b) <= 0) { k = j; break; }
  }
  if (k < 0) return { front: 0, centre: 0 };
  const a = ridge[k - 1]!, b = ridge[k]!, f = (at - a.r) / (b.r - a.r || 1);
  const theta = a.theta + f * (b.theta - a.theta), depth = a.depth + f * (b.depth - a.depth);
  const front = .49 * ctx.wBar * smoothstep01(1.2, 3, depth) * (1 - smoothstep01(.88, 1, sceneR / length));
  if (!(front > 0)) return { front: 0, centre: 0 };
  const centre = ctx.barAngleRad + barSense(ctx) * theta;
  return { centre, front };
}

function barLane(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, r: number, n: number, offset: number) {
  const lanes = new Float64Array(n);
  const { centre, front } = barFront(ctx, flow, sceneR);
  if (!front) return { front, lanes };
  for (let i = 0; i < n; i++) {
    const phi = ringAngle(i, n, offset, ctx.hand);
    for (const s of [0, Math.PI]) {
      const d = phi - centre - s;
      lanes[i]! += gaussian(r * (d - turn * Math.round(d / turn)) / .095);
    }
  }
  normalise(lanes);
  return { front, lanes };
}

// source: ESTIMATE, ~100 pc dust lanes
const LANE_KPC = .04;

export function ringParameters(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number, n: number) {
  const params = spiralRing(ctx, m, g, r, ctx.winding);
  const { arms, sin } = params;
  const sheetWidth = det.hypot(.01 * turn / arms / Math.sqrt(turn), turn / n / Math.sqrt(12), LANE_KPC / (r * Math.max(sin, .1)));
  return { ...params, sheetWidth };
}

export function ringWeights(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number, flow: BarFlow | null, n = bins, offset = 0) {
  const params = ringParameters(ctx, m, g, r, n);
  const { sceneR, response, phase, drift, activity, local, compression, capture, sheetWidth } = params;
  const upstream = ringSpurs(ctx, sceneR, phase);
  const barProfile = barRow(ctx, flow, sceneR, p.barMinimum, ctx.hand);
  const W = new Float64Array(n), HI = new Float64Array(n), H2 = new Float64Array(n), lanes = new Float64Array(n), fragments = new Float64Array(n);
  const sheet = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const phi = ringAngle(i, n, offset, ctx.hand);
    const { shock, lane, sheet: captured } = armShock(params, phi, r, .095, sheetWidth);
    if (capture) sheet[i] = captured;
    const fl = ctx.wFlocc || activity ? evalFlocculentResponse(local, sceneR, phi).fleece : 0;
    lanes[i] = lane * compression;
    fragments[i] = 1 + 3 * Math.max(0, Math.min(1, ctx.params.flocc)) * (fl * fl);

    let wake = 0;
    if (activity && ctx.spurs.length) {
      for (const age of [.5 - 1 / Math.sqrt(12), .5 + 1 / Math.sqrt(12)]) {
        wake += upstream(phi - drift * age) / 2;
      }
    }
    const excess = shock - 1 + wake * Math.max(0, response.profile[0]! - 1);
    W[i] = ringProfile(ctx, params, phi, fl, excess) * (flow ? barWeight(barProfile, ctx.hand * (phi - ctx.barAngleRad), flow.density) : 1);
  }
  const { cold } = distributeGas(m, g, r, params, .49, W, HI, H2, lanes, fragments);
  const bar = n > bins ? barLane(ctx, flow, sceneR, r, n, offset) : { front: 0, lanes: W };
  if (capture) normalise(sheet);
  compressGas(HI, H2, cold, bar, capture, sheet);
  return { HI, H2, W, cold };
}

export function front(c: GalaxyStructureContext, k: number, r: number, phaseShift: number) {
  const radius = r / c.units.kpcPerUnit;
  const phase = c.arms[k]!.wigglePhase;
  const bend = c.hand * (.035 * det.sin(6 * r + phase) + .012 * det.sin(15 * r - phase)) /
    Math.max(.35, r * det.sin(det.atan(c.tanPitch)));
  return spiralArmAngleAtR(c, k, radius, phaseShift + bend);
}

export function featherFrame(c: GalaxyStructureContext) {
  const scale = c.units.kpcPerUnit;
  const length = Math.max(.25, c.params.barLen);
  // Feather spacing along the arm, from Mandowara et al. (2022),
  // table 4 (La Vigne et al. 2006 remeasured), held-out galaxies
  // (NGC 628, 1300, 4736, 5055, 5236) removed: a least-squares line
  // through the other 12 galaxies' 46 spacings gives 0.36 kpc +
  // 0.073 R (rms 0.32 kpc). Integrate dR/dn = sin(pitch) * that.
  const start = .22 + c.wBar * (length - .22);
  const pitch = det.atan(c.tanPitch);
  let rank = 0;
  const spurs = c.spurs.map((sp, i) => {
    if (!i || c.spurs[i - 1]!.armIdx !== sp.armIdx) rank = 0;
    rank += (rank ? 1 : .5) * (.30 + 1.14 * randF32(c.params.seed, STREAM_PHOTO_DUST, i, 56));
    const r0 = start + (start + .36 / (.073 * scale)) * det.expm1(.073 * det.sin(pitch) * rank);
    const kinematics = evalSpiralKinematics(c, r0);
    return { ...sp, r0, kinematics, length: (.48 + 1.18 * randF32(c.params.seed, STREAM_PHOTO_DUST, i, 57)) / scale,
      launch: front(c, sp.armIdx, r0 * scale, kinematics.dustPhaseRad) - kinematics.dustPhaseRad };
  });
  return { ...c, spurs };
}

export function spurIndex(frame: ReturnType<typeof featherFrame>) {
  const { spurs } = frame;
  const byRadius = new Map<number, { i: number; dr: number }[]>();
  for (const [i, sp] of spurs.entries()) {
    const dr = det.tanh(8 * sp.kinematics.deltaOmega / sp.kinematics.omega) * sp.length;
    if (dr <= 0) continue;
    const end = sp.r0 + dr;
    for (let j = Math.floor(10 * Math.min(sp.r0, end)); j <= 10 * Math.max(sp.r0, end); j++) {
      let list = byRadius.get(j);
      if (!list) byRadius.set(j, list = []);
      list.push({ i, dr });
    }
  }
  return byRadius;
}

export function scatterRing(HI: Float64Array, H2: Float64Array, seed: number, index: number, hand: 1 | -1 = 1) {
  for (let j = 0; j < bins; j++) {
    const id = index * bins + (hand < 0 ? bins - 1 - j : j);
    const z = Math.sqrt(-2 * det.log(Math.max(1e-9, randF32(seed, STREAM_PHOTO_DUST, id, 54)))) *
      det.cos(turn * randF32(seed, STREAM_PHOTO_DUST, id, 55));
    const log = .3 * z + .12 * det.whole(Math.max(0, z - 1.5), 2);
    HI[j]! *= det.exp(.45 * log);
    H2[j]! *= det.exp(log);
  }
  normalise(HI);
  normalise(H2);
}
