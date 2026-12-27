import { isAccepted } from '../../../generator';
import { acceptedInputs } from '../../../generator/gas/inputs';
import { params as p } from '../../data/params';
import { ARM_SHARE, armPatterns, barCalm, barFront, barSense, coldNormalisation, ringParameters, type AnalyticDiscGas } from '../../gas/field';
import { logSigma } from '../../gas/flow/disc-structure';
import { leroyPressure } from '../../gas/pressure';
import { MYR_PER_KPC_PER_KMS } from '../../../../../core/math/dynamics-units';
import { evalYoungMidplaneZ, LOCAL_DISC_KPC, smoothstep01, type GalaxyStructureContext } from '../../../subsystems/galaxy-field';
import { DIG_REACH_KPC, prepareGasMaps } from './maps';

const turn = Math.PI * 2;

export function gasInputs(gas: AnalyticDiscGas, ctx: GalaxyStructureContext, n: number) {
  if (isAccepted(ctx.params)) return acceptedInputs(gas, ctx, n);
  const { rows, ...header } = prepareGasMaps(gas, ctx, n, n, true);
  const { bar, profiles: g } = gas.tables, model = gas.model;
  const patterns = armPatterns(ctx), spread = logSigma(ctx);
  const data: number[] = [], list: number[] = [];
  if (bar) for (const d of bar.density) list.push(d);
  const waves = list.length;
  list.push(...ctx.corrugation.waves);
  for (const pattern of patterns) for (const row of rows) {
    const { r, offset } = row, c = pattern.ctx;
    const { sceneR, arms, sin, response, drift, activity, ring, oval, barGate, local, centres,
      compression, capture, direction, structure, lane, wander, cell, holes, feathers } = ringParameters(c, model, g, r, n, bar);
    const profile = list.length;
    list.push(...response.profile, ...centres);
    const fleece = list.length;
    if ((c.wFlocc || activity) && sceneR >= .14 && sceneR <= 3.85) {
      for (const w of local.flocWavelets)
        list.push(w.phi0, w.dPhiHalf, w.r0, c.winding * w.tanPitchLocal, w.sigR, w.amp);
    }
    const spurs = list.length;
    for (const f of feathers) list.push(f.phi, f.gain, 1 / f.width);
    const length = Math.max(c.params.barLen, p.barMinimum);
    const fade = bar && sceneR < length ? c.wBar * (1 - smoothstep01(.88, 1, sceneR / length)) : 0;
    const u = bar ? Math.max(0, Math.min(bar.radii.length - 1.001,
      sceneR * bar.length / length / (bar.radii[1]! - bar.radii[0]!) - .5)) : 0;
    const [laneA, laneB] = barFront(c, bar, sceneR, !!g.ring), laneShare = laneA.front + laneB.front;
    const hi = g.sigmaHI(r), h2 = g.sigmaH2(r), stars = model.stars.surfaceDensity(r) / 1e6;
    const pressure = leroyPressure(hi + h2, stars, g.rd);
    const self = leroyPressure(hi + h2, 0, g.rd);
    const sigma = p.cEff * p.lifetime / MYR_PER_KPC_PER_KMS * n / (turn * r * sin);
    const dr = Math.max(0, sceneR - (ctx.warpStart ?? 1.25)), warp = ctx.params.warpStrength ?? 0;
    const spurEnd = list.length;
    // Only the affected rings carry the local fit. Evaluate it on the
    // host to share the high-order polynomial with stellar positions
    // and avoid cancellation in f32. The list is indexed by azimuth.
    let heights = 0;
    if (pattern === patterns[0] && (ctx.params.localBubble ?? 0) > 0 && Math.abs(r - p.sunR) < LOCAL_DISC_KPC) {
      heights = list.length + 1;
      for (let j = 0; j < n; j++)
        list.push(evalYoungMidplaneZ(ctx, sceneR, turn * (j + .5) / n + offset));
    }
    data.push(
      r, sceneR, offset, n,
      row.atomic, row.diffuse, row.lifted, row.clumped,
      row.digNorm, row.young, p.warmDust, pattern.weight,
      profile, centres.length, arms, direction,
      sin, compression, activity * barGate, smoothstep01(.25, 1, r / g.rd),
      capture, lane, sigma, Math.min(n / 2, Math.ceil(4 * sigma)),
      fleece, spurs, p.floccWeight * c.wFlocc, 3 * Math.max(0, Math.min(1, c.params.flocc)),
      spurEnd, barCalm(c, sceneR), 0, drift,
      smoothstep01(p.nuclearInner, 2 * p.nuclearInner, sceneR) * (1 - smoothstep01(.8 * p.nuclearOuter, p.nuclearOuter, sceneR)),
      Math.max(p.nuclearArms, arms) / 2, c.barAngleRad + c.winding * Math.log(sceneR / p.nuclearInner) / p.nuclearTangent, p.nuclearWidth,
      ring, oval, 2 * Math.max(0, c.params.ring), c.barAngleRad,
      fade, u, bar?.thetaBins ?? 0, barSense(c),
      laneA.centre, n > 64 ? laneShare : 0, hi, h2,
      pressure, self, p.pressureIndex, p.cnmPressure,
      coldNormalisation(g, r, pressure, capture), p.cnmMax, p.cnmIndex, patterns.length,
      warp > 1e-4 ? warp * dr * dr / (1 + (ctx.warpLimit ?? .45) * dr * dr) : 0, ctx.warpAngleRad, waves, ctx.corrugation.waves.length,
      smoothstep01(.7, 3, r) * ctx.corrugation.amplitudePc / (1000 * ctx.units.kpcPerUnit), heights, DIG_REACH_KPC, header.lnSpan,
      wander, structure.twist, structure.sun, cell,
      ...structure.offset, barCalm(c, sceneR) * spread.HI, barCalm(c, sceneR) * spread.H2,
      holes.share, holes.reach, laneA.width, ARM_SHARE,
      laneB.centre, laneB.width, laneA.front / laneA.width, laneB.front / laneB.width,
    );
  }
  return { ...header, rows, data: new Float32Array(data), list: new Float32Array(list), count: patterns.length };
}
