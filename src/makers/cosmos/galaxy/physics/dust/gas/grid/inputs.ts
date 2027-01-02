import * as det from '../../../../../../../core/math/det';
import { barRow } from '../../../gas/flow/bar-row';
import { isAccepted } from '../../../../generator';
import { barFront as catalogueFront, ringParameters as catalogueRing } from '../../../../generator/gas/field';
import { ringSpurData } from '../../../../subsystems/disc/spurs';
import { params as p } from '../../../data/params';
import { armPatterns, type AnalyticDiscGas } from '../../../gas/field';
import { ARM_SHARE, barCalm, ringParameters } from '../../../gas/structure/rings';
import { barFront } from '../../../gas/structure/lanes';
import { coldNormalisation } from '../../../gas/structure/mixture';
import { logSigma } from '../../../gas/flow/disc-structure';
import { leroyPressure } from '../../../gas/pressure';
import { MYR_PER_KPC_PER_KMS } from '../../../../../../../core/physics/dynamics/units';
import { smoothstep01, type GalaxyStructureContext } from '../../../../subsystems/galaxy-field';
import { evalYoungMidplaneZ, LOCAL_DISC_KPC } from '../../../../subsystems/disc/warp';
import { DIG_REACH_KPC, prepareGasMaps } from './maps';

const turn = Math.PI * 2;

export function gasInputs(gas: AnalyticDiscGas, ctx: GalaxyStructureContext, n: number, catalogue = isAccepted(ctx.params)) {
  const { rows, ...header } = prepareGasMaps(gas, ctx, n, n, true, catalogue);
  const { bar, profiles: g } = gas.tables, model = gas.model;
  const patterns = armPatterns(ctx), spread = catalogue ? undefined : logSigma(ctx);
  const data: number[] = [], list: number[] = [];
  if (bar) for (const d of bar.density) list.push(d);
  const waves = list.length;
  list.push(...ctx.corrugation.waves);
  for (const pattern of patterns) for (const row of rows) {
    const { r, offset } = row, c = pattern.ctx;
    const params = catalogue ? catalogueRing(c, model, g, r, n) : ringParameters(c, model, g, r, n, bar);
    const { sceneR, arms, sin, response, drift, activity, ring, oval, barGate, local, centres, compression, capture, direction } = params;
    const profile = list.length;
    list.push(...response.profile, ...centres);
    const fleece = list.length;
    if ((c.wFlocc || activity) && sceneR >= .14 && sceneR <= 3.85) {
      for (const w of local.flocWavelets)
        list.push(w.phi0, w.dPhiHalf, w.r0, c.winding * w.tanPitchLocal, w.sigR, w.amp);
    }
    const spurs = list.length;
    let lane: number, centre: number, laneShare: number, width: number, gain: number;
    const tail: number[] = [];
    if ('sheetWidth' in params) {
      const { cache, grand, innerGate, sigPhi } = ringSpurData(c, sceneR, params.phase);
      if (activity) for (const pt of cache) list.push(pt.phi, pt.env);
      const ridge = catalogueFront(c, bar, sceneR);
      centre = ridge.centre;
      laneShare = ridge.front;
      lane = params.sheetWidth;
      width = .52 * sigPhi;
      gain = grand * innerGate;
    } else {
      const { feathers, wander, structure, cell, holes } = params;
      for (const f of feathers) list.push(f.phi, f.gain, 1 / f.width);
      const [laneA, laneB] = barFront(c, bar, sceneR, !!g.ring);
      centre = laneA.centre;
      laneShare = laneA.front + laneB.front;
      lane = params.lane;
      width = barCalm(c, sceneR);
      gain = 0;
      tail.push(
        wander, structure.twist, structure.sun, cell,
        ...structure.offset, width * spread!.HI, width * spread!.H2,
        holes.share, holes.reach, laneA.width, ARM_SHARE,
        laneB.centre, laneB.width, laneA.front / laneA.width, laneB.front / laneB.width,
      );
    }
    const hi = g.sigmaHI(r), h2 = g.sigmaH2(r), stars = model.stars.surfaceDensity(r) / 1e6;
    const pressure = leroyPressure(hi + h2, stars, g.rd);
    const self = leroyPressure(hi + h2, 0, g.rd);
    const sigma = p.cEff * p.lifetime / MYR_PER_KPC_PER_KMS * n / (turn * r * sin);
    const dr = Math.max(0, sceneR - (ctx.warpStart ?? 1.25)), warp = ctx.params.warpStrength ?? 0;
    const spurEnd = list.length;
    let heights = 0;
    if (pattern === patterns[0] && (ctx.params.localBubble ?? 0) > 0 && Math.abs(r - p.sunR) < LOCAL_DISC_KPC) {
      heights = list.length + 1;
      for (let j = 0; j < n; j++)
        list.push(evalYoungMidplaneZ(ctx, sceneR, turn * (j + .5) / n + offset));
    }
    data.push(
      r, sceneR, offset, n,
      row.atomic, row.diffuse, row.lifted, row.clumped,
      catalogue ? row.young : row.digNorm, row.young, p.warmDust, pattern.weight,
      profile, centres.length, arms, direction,
      sin, compression, activity * barGate, smoothstep01(.25, 1, r / g.rd),
      capture, lane, sigma, Math.min(n / 2, Math.ceil(4 * sigma)),
      fleece, spurs, p.floccWeight * c.wFlocc, 3 * Math.max(0, Math.min(1, c.params.flocc)),
      spurEnd, width, gain, drift,
      smoothstep01(p.nuclearInner, 2 * p.nuclearInner, sceneR) * (1 - smoothstep01(.8 * p.nuclearOuter, p.nuclearOuter, sceneR)),
      Math.max(p.nuclearArms, arms) / 2, c.barAngleRad + c.winding * det.log(sceneR / p.nuclearInner) / p.nuclearTangent, p.nuclearWidth,
      ring, oval, 2 * Math.max(0, c.params.ring), c.barAngleRad,
      ...barRow(c, bar, sceneR, p.barMinimum),
      centre, n > 64 ? laneShare : 0, hi, h2,
      pressure, self, p.pressureIndex, p.cnmPressure,
      coldNormalisation(g, r, pressure, capture), p.cnmMax, p.cnmIndex, patterns.length,
      warp > 1e-4 ? warp * dr * dr / (1 + (catalogue ? .45 : ctx.warpLimit ?? .45) * dr * dr) : 0, ctx.warpAngleRad, waves, ctx.corrugation.waves.length,
      smoothstep01(.7, 3, r) * ctx.corrugation.amplitudePc / (1000 * ctx.units.kpcPerUnit), heights,
      catalogue ? 0 : DIG_REACH_KPC, catalogue ? 0 : header.lnSpan, ...tail,
    );
  }
  return { ...header, rows, data: new Float32Array(data), list: new Float32Array(list), count: patterns.length };
}
