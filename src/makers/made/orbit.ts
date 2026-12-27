/** A craft's place on its way round a world: a circle by the worlds' own law (engine/way.ts), at a height, tilted against the equator. */
import type { Item, Quat } from '../../engine/kind';
import type { V3 } from '../../core/matter/types';
import { orbitWay } from '../../engine/way';
import type { StarSystem } from '../../universe/systems/record';

/** Of a station: its hulls, along its y, lie along the way, and its z is away from the world. */
const ALONG: Quat = [0, 0, -Math.SQRT1_2, Math.SQRT1_2];
/** `frame`: the world's own that does not turn with it, `<system>/<body>`. `phase`: how far on it is at the clock's nought, 0 to 1. `flip`: from the record's axes to the scene's (engine/worlds/system/index.ts, outward). */
export function onOrbit(s: StarSystem, about: string, frame: string, o: { heightM: number; incRad: number; node?: number; phase?: number }, flip: (v: readonly number[]) => V3, craft: 'station' | 'ship'): Item<unknown>['place'] {
  const world = s.bodies.find(b => b.id === about);
  if (!world) throw new Error(`No body '${about}' to go round`);
  return { frame, offset: [0, 0, 0], turn: craft === 'station' ? ALONG : [0, 0, 0, 1], way: orbitWay(s, about, { a: world.radius + o.heightM, e: 0, inc: o.incRad, node: o.node ?? 0, peri: 0, phase: o.phase ?? 0 }, flip, craft === 'station' ? 'world' : 'push') };
}
