import * as det from '../../../../../../core/math/det';
import { params as p } from '../../data/params';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../../universe/stream/names';
import { barSense } from '../flow/bar-row';
import { gaussian } from '../flow/profile.twin';
import { type BarFlow } from '../flow/bar';
import { discStructure, patchGain, STRUCTURE_RMS } from '../flow/disc-structure';
import { type Crossing } from '../flow/feathers';
import { unevenScale } from '../flow/uneven';
import { gamerNoise } from '../../dust/gamer';
import { smoothstep01, type GalaxyStructureContext } from '../../../subsystems/disc-pattern';
import { NUCLEAR_RING } from '../profiles';
import { ringAngle, turn, normalise } from './azimuth';

/**
 * Dust lanes of a bar. Their course is the flow's crowding ridge (bar-flow.ts)
 * from the bar's end inwards, offset to the leading side; where that ridge
 * leaves the lane for its own inner ring, the lane curves on through a quarter
 * turn into the nuclear ring. The flow's linear orbits cannot shock, so the
 * lane's share of the cold gas and its width are set: .6 of the ring's gas, in
 * 60 pc (1 sigma), halved and then gone where the bar's end joins the arms (cloud/galaxy-real). Assumed; gas simulations of bars put a thin shock there
 * and empty the rest of the bar (Athanassoula 1992 MNRAS 259 345).
 */
const BAR_LANE = { share: .6, width: .06 } as const;
interface Lane { r: number[]; theta: number[] }
const lanesOf = new WeakMap<BarFlow, Lane>();
function barCourse(flow: BarFlow, nuclear: number): Lane {
  let lane = lanesOf.get(flow);
  if (lane) return lane;
  const ridge = flow.ridge;
  let first = ridge.length - 1;
  while (first > 0 && Math.abs(ridge[first - 1]!.theta - ridge[first]!.theta) < .12) first--;
  const r: number[] = [], theta: number[] = [];
  const mean = (k: number) => {
    let sum = 0, n = 0;
    for (let j = Math.max(first, k - 3); j <= Math.min(ridge.length - 1, k + 3); j++) { sum += ridge[j]!.theta; n++; }
    return sum / n;
  };
  const start = ridge[first]!.r, from = mean(first);
  for (let k = 0; k < 24 && nuclear < start; k++) {
    const u = k / 24;
    r.push(nuclear * det.pow((start / nuclear), u));
    theta.push(from + det.pow((1 - u), 1.5) * Math.PI / 2);
  }
  for (let k = first; k < ridge.length; k++) { r.push(ridge[k]!.r); theta.push(mean(k)); }
  lanesOf.set(flow, lane = { r, theta });
  return lane;
}
interface BarCrossing { centre: number; front: number; width: number }
// source: ESTIMATE, feather spacing near centre (kpc)
const BAR_PATCH = .8;
// source: ESTIMATE
const BAR_LANE_SIGMA = .4, BAR_WIDTH_SIGMA = .45;
export function barFront(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, ringed = false): [BarCrossing, BarCrossing] {
  const none = { front: 0, centre: 0, width: 1 }, length = Math.max(ctx.params.barLen, p.barMinimum);
  if (!flow || !ctx.wBar || flow.ridge.length < 2 || sceneR >= 1.1 * length) return [none, none];
  // The Milky Way's nuclear ring is measured, about 150 pc (Molinari+2011 arXiv:1105.5486: 100 pc);
  // others get the x2 ring of the scene.
  const scale = flow.length / length, at = sceneR * scale;
  const { r, theta } = barCourse(flow, ringed ? .15 : (ctx.rings?.x2 ?? NUCLEAR_RING.radius * length) * scale);
  if (at <= r[0]! || at >= r[r.length - 1]!) return [none, none];
  let k = 1;
  while (r[k]! < at) k++;
  const f = (at - r[k - 1]!) / (r[k]! - r[k - 1]!), angle = theta[k - 1]! + f * (theta[k]! - theta[k - 1]!);
  const slope = (theta[k]! - theta[k - 1]!) / (r[k]! - r[k - 1]!);
  const { offset } = discStructure(ctx), u = at / flow.length;
  // source: ESTIMATE, cloud/galaxy-real
  const back = .6 * Math.min(1, unevenScale(ctx.params)) * det.pow(smoothstep01(.7, 1.1, u), 1.5);
  return [0, 1].map(side => {
    const rough = (lane: number) => (gamerNoise(at / BAR_PATCH + offset[0], 9.5 * side + 3.5, lane + .5) +
      .5 * gamerNoise(2 * at / BAR_PATCH + offset[1], 9.5 * side + 3.5, lane + 1.5)) /
      (STRUCTURE_RMS * Math.sqrt(1.25));
    const thick = BAR_LANE.width * (.7 + .9 * u) * patchGain(BAR_WIDTH_SIGMA, rough(100), 1);
    const wander = 1.3 * BAR_LANE.width * rough(110) / at;
    return {
      centre: ctx.barAngleRad + side * Math.PI + barSense(ctx) * (angle + wander - back),
      width: Math.min(.5 * at, thick * det.hypot(1, at * slope)),
      front: .5 * BAR_LANE.share * ctx.wBar * Math.min(1.8, patchGain(BAR_LANE_SIGMA, rough(120), 1))
        * smoothstep01(r[0]!, 1.1 * r[0]!, at) * (1 - .5 * smoothstep01(.4, .9, u)) * (1 - smoothstep01(.8, 1.1, u)),
    };
  }) as [BarCrossing, BarCrossing];
}

/**
 * Short feathers on the side the gas of a bar lane comes from: gas on its way
 * in from the bar's end collects before it meets the shock, seen as dust spurs
 * at a large angle to the lane (Sheth+2000 ApJ 532, 221). Listed like the
 * arms' feathers, one ring at a time. Spacing, length (0.25 to 0.9 kpc),
 * angle and contrast are assumed.
 */
export function barFeathers(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, r: number, cell: number, ringed = false): Crossing[] {
  const out: Crossing[] = [], length = Math.max(ctx.params.barLen, p.barMinimum);
  if (!flow || !ctx.wBar || sceneR >= 1.1 * length || r < .15 * length) return out;
  const k = r / sceneR, L = length * k, seed = ctx.params.seed >>> 0;
  for (const side of [0, 1]) {
    let root = .2 * L;
    for (let i = 0; i < 40 && root < .95 * L; i++) {
      const u = (lane: number) => randF32(seed, STREAM_PHOTO_DUST, 5000 + 40 * side + i, lane);
      const reach = .25 + .65 * u(67), lean = .35 + .5 * u(68), gain = 1.5 + 3.5 * u(69);
      const s = (r - root) / lean;
      root += (.25 + .5 * u(70)) * Math.max(.5, Math.min(1, L / 4));
      if (s < 0 || s > reach) continue;
      const lane = barFront(ctx, flow, sceneR, ringed)[side]!;
      if (!lane.front) continue;
      const sigma = det.hypot(.045, .5 * cell), slope = Math.sqrt(1 - lean * lean) / (lean * r);
      out.push({ phi: lane.centre - barSense(ctx) * s * Math.sqrt(1 - lean * lean) / r,
        gain: ctx.wBar * gain * smoothstep01(1, 3.5, s * Math.sqrt(1 - lean * lean) / lane.width) * (1 - smoothstep01(.4, 1, s / reach)) * .045 / sigma,
        width: sigma * det.hypot(1, r * slope) / r, slope: -barSense(ctx) * slope, site: -1 - i });
    }
  }
  return out;
}

export function barLane(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, r: number, n: number, offset: number, ringed: boolean, patchy: Float64Array) {
  const lanes = new Float64Array(n), pair = barFront(ctx, flow, sceneR, ringed), front = pair[0].front + pair[1].front;
  if (!front) return { front, lanes };
  for (let i = 0; i < n; i++) {
    const phi = ringAngle(i, n, offset, ctx.hand);
    for (const c of pair) {
      const d = phi - c.centre;
      lanes[i]! += patchy[i]! * c.front / c.width * gaussian(r * (d - turn * Math.round(d / turn)) / c.width);
    }
  }
  normalise(lanes);
  return { front, lanes };
}
