import { positionAt, PC_PER_KM, type Frame } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../core/result';
import { drawnOf, type Sphere } from '../../../engine/simulate/worlds/scene';
import { solidFrom } from '../../../engine/simulate/matter/surface/solid';
import { Contact, type Cast, type ContactWorld, type SurfaceFault } from '../../../engine/simulate/solid/contact';
import { reliefOf } from '../../../engine/simulate/solid/feet';
import { NOT_MADE, ROCK } from '../../../engine/simulate/solid/ground/triangles';
import { Space } from '../../../engine/simulate/solid/space';
import { len, type Vector3 } from '../../../engine/simulate/solid/geometry/vec';
import { heldCount, heldSoil } from '../../../makers/land/planet-sites/land/ground/held';
import type { BareSession } from '../../../session/index';
import { footing } from '../../flight/walk';

export type ContactFault = { kind: 'no ground here' | 'unknown question' | 'not in yet'; says: string };
// source: OURS, 32 times the work of one way: to the horizon at eye height, 5 km on an Earth
const SPANS = 32;
const METRE_PC = PC_PER_KM / 1000;
const NOT_IN = ['things on the ground', 'bodies without ground'];

function worldOf(sphere: Sphere, ground: Frame): ContactWorld {
  const land = sphere.land!, drawn = (d: Vector3) => drawnOf(land, sphere.radiusM, d);
  const on = footing(sphere, d => drawn(d)?.high ?? 0, () => 0, () => heldCount);
  const most = (d: Vector3) => heldSoil(land, sphere.radiusM, d)?.of?.reduce((a, b) => b[1] > a[1] ? b : a)[0];
  const relief = reliefOf({ ...on, uncertainM: d => drawn(d)?.slack ?? NOT_MADE, matter: d => ({ ...ROCK, what: most(d) ?? ROCK.what }) });
  return { address: ground.id, space: new Space({ relief }), groundAt: () => ground };
}

const told = (cast: Cast) => {
  const plain = (stop: { at: { offset: Vector3 }; world: string; distanceM: number; normal: Vector3 }) => ({ world: stop.world, distanceM: stop.distanceM, atM: stop.at.offset, normal: stop.normal });
  const water = cast.water && { ...plain(cast.water), fromBelow: cast.water.fromBelow };
  switch (cast.state) {
    case 'free': return { ...cast, water };
    case 'unmade': case 'cut short': return { state: cast.state, ...plain(cast), water };
    case 'hit': return { state: cast.state, ...plain(cast), what: cast.what, matter: cast.matter, uncertainM: cast.uncertainM, solid: solidFrom(cast.stuff), mover: cast.mover, water };
  }
};
const saysOf = (error: SurfaceFault): string => {
  switch (error.kind) {
    case 'no such world': return `No ground at ${error.address}`;
    case 'ground not made': return `The ground under the eye is not made yet: between ${error.lowestM} and ${error.highestM} m`;
  }
};

export function contactAsked(session: BareSession, [question = 'ground', ...numbers]: readonly string[]): Result<object, ContactFault> {
  const { travel } = session, moment = session.clock.now;
  const near = travel?.grounded.flatMap(({ id }) => {
    const sphere = travel.sphere(id), ground = sphere?.land && travel.ground(id);
    return sphere && ground ? [{ world: worldOf(sphere, ground), ground, overM: len(travel.place(ground).at) - sphere.radiusM }] : [];
  }).sort((a, b) => a.overM - b.overM);
  if (!travel || !near) return failed({ kind: 'no ground here', says: 'Visit a star first with go star' });
  const contact = new Contact(near.map(n => n.world));
  if (question === 'ray' && !numbers.length) {
    const place = travel.place(), back = place.rows.slice(6, 9), farthest = near.at(-1);
    const wayM = farthest ? 2 * (farthest.overM + farthest.world.space.contents.relief.radiusM) : travel.stars.frame!.radius * travel.stars.frame!.unitPc / METRE_PC;
    return succeeded({ ...told(contact.cast({ moment, from: positionAt(travel.stars.frame!, place.at), wayM: back.map(x => -x * wayM) as Vector3, workSpans: SPANS })), notIn: NOT_IN });
  }
  if (question !== 'ground' && question !== 'sweep') return failed({ kind: 'not in yet', says: `physics ${[question, ...numbers].join(' ')} is not in yet on the bare engine. It takes ground, ray and sweep dx dy dz` });
  if (!near.length) return failed({ kind: 'no ground here', says: 'No world with ground about this star. Use go for another' });
  const { ground, world } = near[0]!, eyeM = travel.place(ground).at, eye = positionAt(ground, eyeM);
  if (question === 'ground') {
    const surface = contact.surface(world.address, moment, eye);
    return surface.ok ? succeeded({ world: world.address, eyeM, ...surface.value, solid: solidFrom(surface.value.matter.what), notIn: NOT_IN }) : failed({ kind: 'no ground here', says: saysOf(surface.error) });
  }
  const wayM = numbers.map(Number);
  if (!wayM.every(Number.isFinite)) return failed({ kind: 'unknown question', says: 'Give three numbers in metres on the axes of the ground' });
  return succeeded({ ...told(contact.cast({ moment, from: eye, wayM: wayM as Vector3, workSpans: SPANS })), notIn: NOT_IN });
}
