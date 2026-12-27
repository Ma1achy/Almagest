import { cameraFocalPx } from '../../core/camera';
import { convert, PC_PER_KM } from '../../core/frames';
import { along, aside, cross, dot, mul, sub, unit } from '../../engine/solid/vec';
import { STAND } from '../../engine/solid/visitor';
import { gravityM } from '../../kinds/black-hole';
import { smooth } from '../../ui/travel';
import { steps } from '../../universe/clock';
import type { LoadedPlace } from '../bench/loaded-place';
import type { PlaceId } from '../bench/places';
import { type Unavailable } from './proof';
import { Missing } from './missing';
import type { Visit } from './proof-session';

export const RENDERING = [
  { id: 'dust', name: 'Dust and gas', view: 'galaxy', debug: 'Dust depth and bare light' },
  { id: 'nebulae', name: 'Nebulae', view: { unavailable: 'The planetary-70 and Cassiopeia studies use a preset galaxy and hand-built nebulae.' }, debug: 'Light with distance' },
  { id: 'rings', name: 'Rings', view: { unavailable: 'The giant and its rings come from a hand-built planet scene.' }, debug: 'Ring plane and shadows' },
  { id: 'stars', name: 'Stars', view: 'system', debug: 'Point to disc' },
  { id: 'hole', name: 'Hole and disc', view: { unavailable: 'The fedHole scene supplies a hand-built black hole and disc.' }, debug: 'Shadow radius' },
  { id: 'air', name: 'Air and clouds', view: 'planet', debug: 'Sky on descent' },
  { id: 'ground', name: 'Ground', view: 'ground', debug: 'Ground pages' },
  { id: 'sea', name: 'Sea', view: 'planet', debug: 'Sea level' },
  { id: 'objects', name: 'Things on the ground', view: 'plants', debug: 'Surfaces and points' },
  { id: 'far', name: 'Far galaxies', view: 'galaxy', debug: 'Near and far light' },
  { id: 'flight', name: 'Galaxy to ground', view: 'ground', debug: 'Arrivals and departures' },
] as const satisfies readonly { id: string; name: string; view: PlaceId | Unavailable; debug: string }[];

export type RenderId = Extract<typeof RENDERING[number], { view: PlaceId }>['id'];
export interface Path { label: string; frames: number; pose(t: number): void }

function approach(visit: Visit, place: LoadedPlace, id: 'ground' | 'flight' | 'air' | 'sea'): Path {
  const s = visit.session, frames = s.flightFrames();
  const body = s.renderer.bodies?.spheres.find(b => b.id === place.place.where.body);
  const solid = frames.solid?.find(b => b.frame.id.endsWith('/' + body?.id));
  if (!solid?.height || !body?.land) throw new Missing('The world has no ground height');
  const ground = solid.ground, radiusM = body.radiusM, up = unit(convert(visit.eye, ground).offset);
  const sea = id === 'sea', heightM = solid.height(up), surfaceM = radiusM + (sea ? Math.max(0, heightM) : heightM);
  const fromM = id === 'flight' ? frames.scene.unitPc / PC_PER_KM * 1e3 * 4 : sea ? radiusM / 100 : radiusM;
  const right = aside(up), ahead = cross(up, right);
  return { label: id, frames: id === 'flight' ? 33 : 17, pose(t) {
    const aboveM = fromM * (STAND / fromM) ** t;
    const look = unit(along(mul(up, -1), ahead, sea ? t * 3 : .15));
    s.clock.now = steps(t * 4);
    visit.look(ground, mul(up, surfaceM + aboveM), look, ahead, 55);
  } };
}

export async function* paths(visit: Visit, id: RenderId, place: LoadedPlace): AsyncGenerator<Path> {
  const s = visit.session;
  const flight = (p: LoadedPlace): Path => ({ label: p.place.label, frames: 7, pose(t) {
    s.clock.now = p.place.moment + steps(t);
    visit.pose(p.at(smooth(t)));
  } });
  if (id === 'dust') {
    yield flight(place);
    yield flight(await visit.open('disc'));
  } else if (id === 'stars') {
    const scene = s.renderer.bodies, sun = scene?.spheres.find(b => b.star);
    if (!scene || !sun) throw new Missing('No star in this system');
    const direction = unit(sub(convert(visit.eye, scene.frame).offset, sun.position));
    const focal = cameraFocalPx(s.camera) * visit.widthPx / s.camera.width;
    yield { label: 'Star ' + sun.id, frames: 12, pose(t) {
      const radiusPx = .25 * 48 ** t, distanceM = sun.radiusM * Math.hypot(1, focal / radiusPx);
      s.clock.now = place.place.moment + steps(t * 60);
      visit.look(scene.frame, along(sun.position, direction, distanceM), mul(direction, -1), aside(direction), 50);
    } };
  } else if (id === 'far') {
    const frame = s.flightFrames().scene, dir = unit([1, .5, 1]);
    const disc = place.record.galaxy.discScale * 1e3 / frame.unitPc;
    yield { label: 'Spot to full disc', frames: 16, pose(t) {
      visit.look(frame, mul(dir, disc * 4 * 500 ** (1 - t)), mul(dir, -1), [0, 0, 1], 50);
    } };
  } else if (id === 'objects') yield flight(place);
  else yield approach(visit, place, id);
}

export function holeRadius(focalPx: number, distanceM: number, massSun: number) {
  // source: Schwarzschild critical impact parameter 3 sqrt(3) GM/c², redshift to a stationary observer (lens/bend.ts).
  const radius = distanceM / gravityM(massSun);
  return focalPx * Math.tan(Math.asin(3 * Math.sqrt(3) * Math.sqrt(1 - 2 / radius) / radius));
}

export function facingSun(visit: Visit, id: string) {
  const f = visit.session.renderer.inspection.frame;
  const world = f?.order.findIndex(b => b.id === id && b.air) ?? -1;
  if (!f || world < 0) throw new Missing('No atmosphere');
  return -dot(unit(f.eyeKm[world]!), unit(sub(f.eyeKm[f.sourceRow[0]!]!, f.eyeKm[world]!)));
}
