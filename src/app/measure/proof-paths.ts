import { cameraFocalPx } from '../../core/camera';
import { convert, PC_PER_KM } from '../../core/frames';
import { fedHole } from '../../engine/body/scene';
import { along, aside, cross, dot, flat, mul, sub, unit, type V3 } from '../../engine/solid/vec';
import { STAND } from '../../engine/solid/visitor';
import { studyBuild } from '../../engine/study';
import { studyPlace, STUDY_FOV_DEG } from '../../engine/study/place';
import { sceneRegion } from '../../engine/study/scenes';
import { livingScene } from '../../kinds/planet/living/scenes';
import { gravityM } from '../../kinds/black-hole';
import { MILKY_WAY_SCENARIO_ID } from '../../makers/galaxy/milky-way';
import { stromgrenPc } from '../../makers/galaxy/physics/gas/ionisation';
import { smooth } from '../../ui/travel';
import { steps } from '../../universe/clock';
import type { LoadedPlace } from '../bench/load-place';
import type { PlaceId } from '../bench/places';
import { Missing } from './proof';
import type { Visit } from './proof-session';

export const RENDERING = [
  { id: 'dust', name: 'Dust and gas', view: 'galaxy', debug: 'Dust depth and bare light' },
  { id: 'nebulae', name: 'Nebulae', view: 'disc', debug: 'Light with distance' },
  { id: 'rings', name: 'Rings', view: 'planet', debug: 'Ring plane and shadows' },
  { id: 'stars', name: 'Stars', view: 'system', debug: 'Point to disc' },
  { id: 'hole', name: 'Hole and disc', view: 'system', debug: 'Shadow radius' },
  { id: 'air', name: 'Air and clouds', view: 'planet', debug: 'Sky on descent' },
  { id: 'ground', name: 'Ground', view: 'ground', debug: 'Ground pages' },
  { id: 'sea', name: 'Sea', view: 'planet', debug: 'Sea level' },
  { id: 'objects', name: 'Things on the ground', view: 'plants', debug: 'Surfaces and points' },
  { id: 'far', name: 'Far galaxies', view: 'galaxy', debug: 'Near and far light' },
  { id: 'flight', name: 'Galaxy to ground', view: 'ground', debug: 'Arrivals and departures' },
] as const satisfies readonly { id: string; name: string; view: PlaceId; debug: string }[];

export type RenderId = typeof RENDERING[number]['id'];
export interface Path { label: string; frames: number; pose(t: number): void }

function approach(visit: Visit, id: 'ground' | 'flight' | 'air' | 'sea'): Path {
  const s = visit.session, frames = s.flightFrames();
  const body = s.renderer.bodies?.spheres.find(b => b.id === (id === 'air' || id === 'sea' ? 'A4' : 'A1'));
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
  } else if (id === 'rings') {
    const scene = livingScene('giant'), ball = scene.spheres.find(b => b.ring)!;
    const up = ball.spin!.pole, sun = unit(sub(scene.spheres[0]!.position, ball.position));
    const radial = unit(flat(sun, up)), side = cross(up, radial);
    yield { label: 'Far, near and across the plane', frames: 14, pose(t) {
      const tilt = .55 * (1 - 2 * t), toward = unit(along(radial, side, .6));
      const eye = along(ball.position, along(mul(toward, Math.cos(tilt)), up, Math.sin(tilt)), ball.radiusM * 45 * (6 / 45) ** smooth(t));
      visit.body({ ...scene, time: steps(t * 60) });
      visit.look(scene.frame, eye, sub(ball.position, eye), up, 50);
    } };
  } else if (id === 'stars') {
    const scene = s.renderer.bodies!, sun = scene.spheres.find(b => b.id === 'A');
    if (!sun) throw new Missing('Star A absent');
    const direction = unit(sub(convert(visit.eye, scene.frame).offset, sun.position));
    const focal = cameraFocalPx(s.camera) * visit.widthPx / s.camera.width;
    yield { label: 'Star A', frames: 12, pose(t) {
      const radiusPx = .25 * 48 ** t, distanceM = sun.radiusM * Math.hypot(1, focal / radiusPx);
      visit.body({ ...scene, spheres: [sun], time: steps(t * 60) });
      visit.look(scene.frame, along(sun.position, direction, distanceM), mul(direction, -1), aside(direction), 50);
    } };
  } else if (id === 'hole') {
    const scene = fedHole(), disc = scene.spheres[0]!.hole!.disc;
    yield { label: 'Accretion disc', frames: 8, pose(t) {
      const eye = mul(unit([1, .3 * t, .35]), gravityM(disc.massSun) * (80 - 32 * t));
      visit.body({ ...scene, time: steps(t * 3600) });
      visit.look(scene.frame, eye, mul(eye, -1), [0, 0, 1], 50);
    } };
  } else if (id === 'nebulae') {
    const region = sceneRegion(s.renderer.getRegions()), frame = s.flightFrames().scene;
    if (region) {
      const centre = [...region.centre] as V3, toward = unit([.35, -.55, .75]);
      yield { label: 'Star-forming region', frames: 7, pose(t) {
        const distance = 3 * stromgrenPc(region.q, 30) / frame.unitPc * 500 ** (1 - t);
        visit.look(frame, along(centre, toward, distance), mul(toward, -1), [0, 0, 1], 50);
      } };
    }
    for (const study of ['planetary-70', 'cassiopeia'] as const) {
      s.applyPreset(MILKY_WAY_SCENARIO_ID);
      s.setParams({ study });
      s.setObs({ redshiftZ: 0 });
      const local = s.flightFrames().scene, p = studyPlace(studyBuild(study), local.unitPc);
      yield { label: study, frames: 7, pose(t) {
        visit.look(local, along(p.centre, sub(p.eye, p.centre), 500 ** (1 - t)), p.ahead, p.up, STUDY_FOV_DEG);
      } };
    }
    if (!region) throw new Missing('No star-forming region in this view');
  } else if (id === 'far') {
    const frame = s.flightFrames().scene, dir = unit([1, .5, 1]);
    const disc = place.record.galaxy.discScale * 1e3 / frame.unitPc;
    yield { label: 'Spot to full disc', frames: 16, pose(t) {
      visit.look(frame, mul(dir, disc * 4 * 500 ** (1 - t)), mul(dir, -1), [0, 0, 1], 50);
    } };
  } else if (id === 'objects') yield flight(place);
  else yield approach(visit, id);
}

export function holeRadius(focalPx: number, distanceM: number, massSun: number) {
  // source: Schwarzschild critical impact parameter 3 sqrt(3) GM/c², redshift to a stationary observer (lens/bend.ts).
  const radius = distanceM / gravityM(massSun);
  return focalPx * Math.tan(Math.asin(3 * Math.sqrt(3) * Math.sqrt(1 - 2 / radius) / radius));
}

export function facingSun(visit: Visit) {
  const f = visit.session.renderer.inspection.frame;
  const world = f?.order.findIndex(b => b.air) ?? -1;
  if (!f || world < 0) throw new Missing('No atmosphere');
  return -dot(unit(f.eyeKm[world]!), unit(sub(f.eyeKm[f.sourceRow[0]!]!, f.eyeKm[world]!)));
}
