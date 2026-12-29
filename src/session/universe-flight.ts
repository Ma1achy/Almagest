import { PC_PER_KM } from '../core/frames';
import { galaxyScale } from '../makers/galaxy/scene/units';
import { StarField } from '../search/far';
import { drawnSeed, galaxySeed } from '../universe/address';
import type { Galaxy } from '../universe/census/galaxy';
import { filmMoment } from '../universe/clock';
import { NONE, specIn } from '../universe/common';
import type { Address, Place, Vec3 } from '../universe/interface';
import { axesOf, between, keyOf } from '../universe/sky';
import { makeSystem } from '../universe/systems/make';
import { galaxyScene } from './galaxy-scene';
import type { SavedSystem } from './star-system';
import { moved, type Universe } from './universe';

// source: src/universe/scenes.json, cluster in seed 1
export const cluster: Address = { level: 7, cell: [35, 51, 17], path: [1] };
export interface Destination { galaxy: Place; star: Place; starId: string; radiusM: number; system: SavedSystem }

export async function destination(u: Pick<Universe, 'record' | 'seed'>, tier?: Parameters<typeof galaxyScene>[2]): Promise<Destination> {
  const r = await u.record({ galaxy: cluster });
  const params = galaxyScene(r.galaxy as Galaxy, drawnSeed(u.seed, cluster), tier);
  const field = new StarField(params, galaxySeed(u.seed, cluster)), axes = axesOf(r.axis, r.turn);
  for (const s of field.ring([0, 0, 0], 0)) {
    if (s.dead) continue;
    const system = { ...s, star: true, mass: 1 }, stars = makeSystem(specIn(system, NONE)).bodies.filter(b => b.kind === 'star');
    if (stars.length !== 1 || stars[0]!.compact) continue;
    const off = [0, 1, 2].map(i => axes.reduce((v, a, j) => v + a[i]! * s.at[j]!, 0) * galaxyScale(params) / 1000);
    return { galaxy: r.place, star: moved(r.place, off), starId: stars[0]!.id, radiusM: stars[0]!.radius, system };
  }
  throw Error('No single star in the central cells of the destination');
}

const unit = (v: Vec3) => { const length = Math.hypot(...v); return v.map(x => x / length) as Vec3; };
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const shift = (p: Place, v: Vec3, dMpc: number) => moved(p, v.map(x => x * dMpc));
const fromM = (m: number) => m * PC_PER_KM / 1e9;

export function universeFlight(home: Place, goal: Destination, fps = 30) {
  const toward = unit(between(home, goal.galaxy)), down = unit(cross(toward, [0, 0, 1]));
  const side = cross(down, toward), along = (angle: number) => toward.map((v, i) => v * Math.cos(angle) + side[i]! * Math.sin(angle)) as Vec3;
  const startMpc = .035, farMpc = 1100, stopMpc = fromM(5 * goal.radiusM);
  const groupMpc = Math.hypot(...between(home, goal.galaxy));
  const missRad = .02;
  const pace = (d: number) => Math.log(d / startMpc) + Math.asinh((d / groupMpc - Math.cos(missRad)) / Math.sin(missRad));
  function outwardMpc(t: number) {
    const wanted = pace(startMpc) + t * (pace(farMpc) - pace(startMpc));
    let lo = startMpc, hi = farMpc;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (pace(mid) < wanted) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  const out = (d: number) => shift(home, along(missRad + 1.2 * smooth(Math.log(d / groupMpc) / Math.log(farMpc / groupMpc))), d);
  const turn = out(farMpc), back = unit(between(goal.star, turn)), length = Math.hypot(...between(goal.star, turn));
  const component = (v: Vec3) => back.reduce((n, x, i) => n + x * v[i]!, 0);
  const eyeAngle = Math.atan2(component(side), component(toward));
  const tilt = Math.asin(component(down));
  const outboundS = 16, turnS = 4, inboundS = 31, totalFrames = (outboundS + turnS + inboundS) * fps;
  function step(index: number) {
    const frame = Math.min(totalFrames, Math.max(0, index)), elapsedS = frame / fps;
    const t = smooth(elapsedS / outboundS), pan = smooth((elapsedS - outboundS) / turnS);
    const inward = smooth((elapsedS - outboundS - turnS) / inboundS);
    const d = outwardMpc(t), left = length * (stopMpc / length) ** inward;
    const eye = inward > 0 ? shift(goal.star, back, left) : out(d);
    const angle = missRad + 1.2 + (eyeAngle - missRad - 1.2) * pan + Math.PI / 2 * Math.sin(Math.PI * pan);
    const turnBack = along(angle).map((x,i) => x * Math.cos(tilt * pan) + down[i]! * Math.sin(tilt * pan)) as Vec3;
    const look = inward > 0 ? back : pan > 0 ? turnBack : unit(between(home, eye));
    const right = unit(cross(down, look));
    const rows: [Vec3, Vec3, Vec3] = [right, cross(look, right), look];
    const stage = inward > 0 ? left < .001 ? 'star' : left < 1 ? 'galaxy' : 'approach'
      : pan > 0 ? 'turn' : d < 2 ? 'group' : d < 2 * groupMpc ? 'cluster' : 'web';
    return { frame, elapsedS, moment: filmMoment(0n, frame, 1 / fps), stage, eye, rows,
      homeMpc: Math.hypot(...between(home, eye)), starMpc: Math.hypot(...between(goal.star, eye)) };
  }
  return { totalFrames, step, goal, target: keyOf(cluster) };
}
