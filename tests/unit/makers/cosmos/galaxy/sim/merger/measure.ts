import { expect } from 'vitest';
import { buildMeetingParcelGrid } from '../../../../../../../src/makers/cosmos/galaxy/laws/local/parcels';
import { openMeetingContext } from '../../../../../../../src/makers/cosmos/galaxy/laws/structure/meetings';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { quatToMat3 } from '../../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';


export const PRESETS = ['antennae_merger', 'merger_parallel_tails', 'merger_coalescing', 'merger_minor'] as const;
export const scenario = (id: string, mTime: number) => ({ ...structuredClone(findScenario(id).params), mTime });
export const antennae = (mTime: number) => scenario('antennae_merger', mTime);
export const emitScene = (id: string, mTime: number) => generateProceduralSplats(scenario(id, mTime));
export const emit = (mTime: number) => emitScene('antennae_merger', mTime);
export function meetingAt(id: string, mTime: number) {
  const params = scenario(id, mTime);
  const meeting = openMeetingContext(id, params.seed, params);
  return {
    scene: buildGalaxyScene(params),
    grid: buildMeetingParcelGrid(meeting, meeting.referenceMoment),
    kpcPerUnit: meeting.kpcPerSceneUnit,
  };
}

export const softplus = (x: number) => (x > 30 ? x : Math.log1p(Math.exp(x)));
export const quantile = (a: number[], q: number): number => {
  const b = [...a].sort((x, y) => x - y);
  return b[Math.min(b.length - 1, Math.floor(q * b.length))]!;
};

export const angleDeg = (a: number[], b: number[]): number => {
  const c = Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) /
    (Math.hypot(a[0]!, a[1]!, a[2]!) * Math.hypot(b[0]!, b[1]!, b[2]!));
  return (Math.acos(Math.min(1, c)) * 180) / Math.PI;
};

export function temporal(p: ReturnType<typeof emit>, c: ReturnType<typeof emit>, n: ReturnType<typeof emit>) {
  const index = (frame: ReturnType<typeof emit>) =>
    new Map(frame.structureCtx.clusters?.map(cluster => [cluster.seed, cluster]));
  const P = index(p), C = index(c), N = index(n);
  const speed: number[] = [], acc: number[] = [], amp: number[] = [], turn: number[] = [];
  const major = ({ tidal, quat }: NonNullable<typeof c.structureCtx.clusters>[number]) => {
    const axis = tidal.indexOf(Math.max(...tidal));
    const basis = quatToMat3(...quat, new Float64Array(9));
    return [basis[axis]!, basis[3 + axis]!, basis[6 + axis]!];
  };
  let missing = 0;
  for (const [id, here] of C) {
    const prev = P.get(id), next = N.get(id);
    if (!prev || !next) {
      missing++;
      continue;
    }
    const steps = here.center.map((x, d) => next.center[d]! - 2 * x + prev.center[d]!);
    speed.push(Math.hypot(...next.center.map((x, d) => (x - prev.center[d]!) / 2)));
    acc.push(Math.hypot(...steps));
    if (Math.max(next.lum1e6LsunR, here.lum1e6LsunR) > softplus(-12)) {
      amp.push(Math.abs(Math.log(next.lum1e6LsunR / here.lum1e6LsunR)));
    }
    const [long, wide] = [...here.tidal].sort((a, b) => b - a);
    if (long! > wide!) turn.push(angleDeg(major(here), major(next)));
  }
  return { missing, speed99: quantile(speed, 0.99), acc99: quantile(acc, 0.99), amp99: quantile(amp, 0.99), turn99: quantile(turn, 0.99) };
}

export function expectCoherence(r: ReturnType<typeof temporal>) {
  expect(r.missing).toBe(0);
  expect(r.speed99).toBeLessThan(0.15);
  expect(r.acc99).toBeLessThan(0.1);
  expect(r.amp99).toBeLessThan(0.02);
  expect(r.turn99).toBeLessThan(25);
}
