import { seconds, steps } from '../../../universe/time/clock';
import type { BareSession } from '../../../session/index';
import { orbits } from '../../flight/orbits-now.dev';
import { usage } from '../../verbs.mjs';

export function framesAsked(s: BareSession, what: 'orbits' | 'frames', at: string | undefined) {
  if (what === 'orbits') {
    const system = s.travel?.stars.system ?? usage('Visit a star first with go star');
    return { now: orbits(system, s.clock.now), ...at !== undefined && { at: orbits(system, steps(Number(at))) } };
  }
  if (at !== undefined) usage('The frames of another moment are not in yet on the bare engine. Use physics orbits --at, or time set');
  const { scene, known } = s.flightFrames();
  return { seconds: seconds(s.clock.now), scene: scene.id, frames: known.map(({ id, kind, unitPc, radius, parent }) => ({ id, kind, unitPc, radius, parent: parent?.id ?? null })) };
}
