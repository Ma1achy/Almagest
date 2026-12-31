import { params as p } from '../../data/params';
import type { GalaxyPotential } from '../../potential';
import { barRow } from '../flow/bar-row';
import { gaussian, barWeight } from '../flow/profile.twin';
import { type BarFlow } from '../flow/bar';
import { type GasProfiles } from '../profiles';
import { dispersionHI } from '../flow/vertical';
import {
  complexesAt,
  discStructure,
  holesAt,
  holeSetting,
  LANE_SIGMA,
  laneWidth,
  logSigma,
  patchGain,
  SUN_COLUMN,
  structureAt,
  wanderWidth,
} from '../flow/disc-structure';
import { featherSum, feathersAt } from '../flow/feathers';
import { smoothstep01, type GalaxyStructureContext } from '../../../subsystems/disc-pattern';
import { evalFlocculentResponse } from '../../../subsystems/disc/features';
import { bins, turn, normalise } from './azimuth';
import { shield, cloudShare } from './shielding';
import { spiralRing } from './spiral';
import { distributeGas, compressGas } from './mixture';
import { barFeathers, barLane } from './lanes';

// source: Nieten+2006 (astro-ph/0512563)
export const ARM_SHARE = .7;

export const leverArm = (ctx: GalaxyStructureContext, r: number) => Math.max(.35, r * ctx.tanPitch / Math.hypot(1, ctx.tanPitch));

export function armShock(
  ring: ReturnType<typeof spiralRing>, phi: number, r: number, width: number, sheetWidth?: number,
) {
  const { centres, states, direction, response, arms, sin, drift } = ring;
  let shock = 0, norm = 0, lane = 0, born = 0, sheet = 0;
  for (const [k, centre] of centres.entries()) {
    const { gain, width: broad } = states[k]!;
    const d = phi - centre;
    const offset = d - turn * Math.round(d / turn);
    const u = (offset * direction % bins + bins) % bins;
    const j = Math.floor(u), a = response.profile[j]!;
    const w = gaussian(offset * arms / 1.35);
    norm += w;
    shock += w * (1 + gain * (a + (u - j) * (response.profile[(j + 1) % bins]! - a) - 1));
    lane += gain * gaussian(r * sin * offset / (width * broad));
    if (sheetWidth !== undefined) sheet += gain * gaussian(offset / sheetWidth);
    else {
      const aged = d - .5 * drift;
      born += gain * gaussian(r * sin * (aged - turn * Math.round(aged / turn)) / (2.5 * width));
    }
  }
  return { shock: shock / (norm || 1), lane, born, sheet };
}

export function ringProfile(ctx: GalaxyStructureContext, params: ReturnType<typeof spiralRing>, phi: number, fl: number, excess: number) {
  const { sceneR, arms, oval, ring, activity, barGate } = params;
  const fragmentsGain = 1 + p.floccWeight * ctx.wFlocc * fl;
  const nuclear = 1 + smoothstep01(p.nuclearInner, 2 * p.nuclearInner, sceneR) *
    (1 - smoothstep01(.8 * p.nuclearOuter, p.nuclearOuter, sceneR)) *
    gaussian(Math.sin(Math.max(p.nuclearArms, arms) * (phi - ctx.barAngleRad -
      ctx.winding * Math.log(sceneR / p.nuclearInner) / p.nuclearTangent) / 2) / p.nuclearWidth);
  const ringRadius = sceneR * (1 - oval * Math.cos(2 * (phi - ctx.barAngleRad)));
  const crowding = 1 + 2 * Math.max(0, ctx.params.ring) *
    gaussian((ringRadius - ring) / (.08 * ring));
  return (1 + activity * barGate * excess) * fragmentsGain * nuclear * crowding;
}

export function ringParameters(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number, n: number, flow: BarFlow | null) {
  const params = spiralRing(ctx, m, g, r, -ctx.winding);
  const { sceneR, barGate, activity } = params;
  const structure = discStructure(ctx), lane = laneWidth(r), wander = barGate * wanderWidth(r) / leverArm(ctx, r), cell = turn * r / n;
  const holes = holeSetting(g.sigmaH2(r) * 1e9 / g.masses.depletion, dispersionHI(r / g.r25) / m.sample('nuZ', r));
  const feathers = [...feathersAt(ctx, m, r, activity * barGate, cell), ...barFeathers(ctx, flow, sceneR, r, cell, !!g.ring)];
  return { holes, feathers, ...params, structure, lane, wander, cell };
}

export const barCalm = (ctx: GalaxyStructureContext, sceneR: number) =>
  1 - .75 * ctx.wBar * (1 - smoothstep01(.4, .85, sceneR / Math.max(ctx.params.barLen, p.barMinimum)));

export function ringWeights(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number, flow: BarFlow | null, n = bins, offset = 0) {
  const params = ringParameters(ctx, m, g, r, n, flow);
  const { sceneR, activity, barGate, local, compression, capture, structure, lane: width, wander, cell, holes, feathers } = params;
  const barProfile = barRow(ctx, flow, sceneR, p.barMinimum);
  const W = new Float64Array(n), HI = new Float64Array(n), H2 = new Float64Array(n), lanes = new Float64Array(n), fragments = new Float64Array(n);
  const patch = new Float64Array(n), gates = new Float64Array(n), near = new Float64Array(n), hole = new Float64Array(n), patchy = new Float64Array(n);
  const calm = barCalm(ctx, sceneR);
  for (let i = 0; i < n; i++) {
    const phi = turn * (i + .5) / n + offset, { shift, log, gate } = structureAt(structure, r, phi, cell);
    const wandered = phi - wander * shift;
    patch[i] = calm * log;
    gates[i] = calm * gate;
    near[i] = gate;
    const { shock, lane, born } = armShock(params, wandered, r, width);
    const fl = ctx.wFlocc || activity ? evalFlocculentResponse(local, sceneR, phi).fleece : 0;
    hole[i] = holesAt(structure, holes, r, phi, cell, 1 + activity * barGate * (1.5 * born - .5), gate * calm) *
      complexesAt(structure, r, phi, cell, gate * calm) *
      (1 + featherSum(feathers, wandered) * patchGain(LANE_SIGMA, log, gate));
    patchy[i] = patchGain(LANE_SIGMA, log, gate);
    lanes[i] = lane * compression * patchy[i]!;
    fragments[i] = 1 + 3 * Math.max(0, Math.min(1, ctx.params.flocc)) * fl ** 2;
    W[i] = ringProfile(ctx, params, phi, fl, shock - 1) * (flow ? barWeight(barProfile, phi - ctx.barAngleRad, flow.density) : 1);
  }
  const { hi, h2, cold } = distributeGas(m, g, r, params, ARM_SHARE, W, HI, H2, lanes, fragments);
  const bar = n > bins ? barLane(ctx, flow, sceneR, r, n, offset, !!g.ring, patchy) : { front: 0, lanes: W };
  compressGas(HI, H2, cold, bar, capture, lanes);
  const spread = logSigma(ctx);
  for (let i = 0; i < n; i++) {
    HI[i] = SUN_COLUMN[0] + near[i]! * (HI[i]! * hole[i]! * patchGain(spread.HI, patch[i]!, gates[i]!) - SUN_COLUMN[0]);
    H2[i] = SUN_COLUMN[1] + near[i]! * (H2[i]! * hole[i]! * patchGain(spread.H2, patch[i]!, gates[i]!) - SUN_COLUMN[1]);
  }
  normalise(HI);
  normalise(H2);
  shield(HI, H2, hi, h2);
  return { HI, H2, W, cold, clumped: cloudShare(H2) };
}
