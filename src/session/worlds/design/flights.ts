import { AU_M, SUN_RADIUS_M, type BodyScene, type Ride, type Sphere } from '../../../engine/simulate/worlds/scene';
import { childFrame, PC_PER_KM } from '../../../core/physics/frames/coordinates';
import { inFrame, standing } from '../../../core/physics/frames/stand';
import { add, cross, dot, scale, unit } from '../../../core/math/vec';
import type { Quat } from '../../../core/physics/matter/types';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { FLOWN, bodyPose } from '../../../makers/built/made/flights/pose';
import { burningAt } from '../../../makers/built/made/plumes/plume';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../../../makers/cosmos/galaxy/catalogue/milky-way';
import type { LaidRecord } from '../../../makers/shared/records/things';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { sceneFrame } from '../../../universe/time/scene-frames';

interface View { readonly title: string; readonly craft: string; readonly beside: string; readonly eyeM: Vector3; readonly fovDeg: number }
const VIEWS: Readonly<Record<string, View>> = {
  'flight-shuttle': { title: 'Shuttle, flown by the clock', craft: 'winged-carrier', beside: 'orbiter', eyeM: [35, -95, 25], fovDeg: 45 },
  'flight-shuttle-booster': { title: 'Booster of the Shuttle, flown by the clock', craft: 'winged-carrier', beside: 'booster-left', eyeM: [-30, -70, 20], fovDeg: 45 },
  'flight-shuttle-tank': { title: 'Tank of the Shuttle, flown by the clock', craft: 'winged-carrier', beside: 'tank', eyeM: [30, -80, 30], fovDeg: 45 },
  'flight-moon-rocket': { title: 'Saturn V, flown by the clock', craft: 'three-to-the-moon', beside: 'stage2', eyeM: [-60, -170, 40], fovDeg: 45 },
  'flight-moon-rocket-first': { title: 'First stage of Saturn V, flown by the clock', craft: 'three-to-the-moon', beside: 'stage0', eyeM: [-40, 110, 30], fovDeg: 45 },
  'flight-shuttle-fire': { title: 'Shuttle on its way up, with its fire', craft: 'winged-carrier', beside: 'orbiter', eyeM: [70, -210, -35], fovDeg: 45 },
  'flight-moon-rocket-fire': { title: 'Saturn V on its way up, with its fire', craft: 'three-to-the-moon', beside: 'stage1', eyeM: [-110, -430, -70], fovDeg: 45 },
  'flight-shuttle-trail': { title: 'Shuttle on its way up, with its smoke', craft: 'winged-carrier', beside: 'orbiter', eyeM: [750, 500, 10], fovDeg: 30 },
  'flight-moon-rocket-trail': { title: 'Saturn V on its way up, with its smoke', craft: 'three-to-the-moon', beside: 'stage1', eyeM: [750, 500, 10], fovDeg: 30 },
};
export const flightNames = Object.keys(VIEWS);

// source: OURS, a launch every two hours, on the hour of the universe clock
const EVERY_S = 7200;
export const flightSeconds = (time: Moment) => EVERY_S * phase(time, rate(EVERY_S));
const WORLD = 'world', TILT: Quat = standing([0.48, 0.36, 0.8], 0), lies = (v: Vector3): Vector3 => [...inFrame(TILT, v)];
export const fromFlight = lies;
const three = ([x = 0, y = 0, z = 0]: readonly number[]): Vector3 => [x, y, z];
const STILL: Quat = [0, 0, 0, 1];
const AXES: readonly Vector3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function flightStage(name: string, livingSphere: (id: string, at: Vector3, radiusM: number) => Sphere) {
  const view = VIEWS[name], flight = view && FLOWN[view.craft];
  if (!view || !flight) return;
  const bodies = Object.keys(flight.centres), { radiusM, turnMS } = flight;
  const laid: readonly LaidRecord[] = bodies.map(body => ({ kind: 'made-thing', line: `craft look id=${view.craft} only=${body}`, body: WORLD, rides: body,
    offset: [...scale(three(flight.centres[body]!), -1)], turn: [0, 0, 0, 1] }));
  const at = (time: Moment) => {
    const t = flightSeconds(time);
    const rides = bodies.map((id): Ride => { const { atM, turned } = bodyPose(flight, id, t); return { id, on: WORLD, offset: lies(atM), rotation: AXES.flatMap(axis => lies(three(inFrame(turned, axis)))) }; });
    const { atM } = bodyPose(flight, view.beside, t), up = unit(atM), along = unit(cross([0, 1, 0], up)), side = cross(up, along);
    const away = add(add(scale(along, view.eyeM[0]), side, view.eyeM[1]), up, view.eyeM[2]), back = scale(unit(away), -1);
    const fires = burningAt(view.craft, t).map(({ body, plume }, i) => ({ id: String(i), on: WORLD, rides: bodies[body]!, offset: [...scale(three(flight.centres[bodies[body]!]!), -1)] as Vector3, turn: STILL, plumes: [plume] }));
    return { rides, fires, look: { eye: three(add(lies(atM), lies(three(away)))), fwd: lies(three(back)), up: lies(three(unit(add(up, back, -dot(up, back))))), fov: view.fovDeg } };
  };
  const dir = galacticDirection(75, 18), k = 4.1 / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: name, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: three(SUN_POSITION.map((x, i) => x + dir[i]! * k)), radius: 40 * AU_M });
  const spheres: Sphere[] = [
    { id: 'sun a', position: lies(three(scale(unit([0.45, -0.75, 0.5]), AU_M))), radiusM: SUN_RADIUS_M, temperatureK: 5772 },
    { ...livingSphere(WORLD, [0, 0, 0], radiusM), smoke: { flight: view.craft }, spin: { pole: lies([0, 1, 0]), periodS: 2 * Math.PI * radiusM / turnMS } },
  ];
  const scene: BodyScene = { frame, detailed: 1, time: 0n, laid, spheres, ...at(0n) };
  return { name: view.title, scene, at };
}
