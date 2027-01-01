import { each } from '../../../../core/math/geometry/components';
import { dot, len, unit, type Vector3 } from '../../../../core/math/vec';
import { convert } from '../../../../core/physics/frames/coordinates';
import type { CandelaPerM2 } from '../../../../core/units';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { bandRedshift } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { channelBands } from '../../../../makers/cosmos/galaxy/spectrum/spectra';
import type { BodyScene } from '../../../simulate/worlds/scene';
import { cameraPlace, type CameraState } from '../flight/state';
import type { Look } from '../graph/look';
import { besideLook, cardLight, lookIn, shiningLook, thrownLook, worldMeter } from './scene-exposure';
import { groundShare, worldShare } from './share';
import { bodiesFromEye, viewOf, worldFills } from './world-fills';

export interface WorldSeen {
  readonly own?: Look;
  readonly beside?: Look;
  readonly meter: readonly [light: number, share: number, key: number, how: number];
  readonly share: number;
  readonly ground: number;
  readonly mean: number;
  readonly sunUp: number;
  readonly nearest?: string;
  readonly system: boolean;
}

function nearestLit(scene: BodyScene, camera: CameraState, frames: FlightFrames) {
  const eye = convert(cameraPlace(camera, frames), scene.frame).offset, from = (a: Vector3, b: Vector3): Vector3 => each(i => b[i]! - a[i]!);
  const [world] = scene.spheres.filter(({ albedo }) => albedo !== undefined).sort((a, b) => len(from(a.position, eye)) - a.radiusM - len(from(b.position, eye)) + b.radiusM);
  const sun = scene.spheres.find(({ albedo, temperatureK }) => albedo === undefined && temperatureK > 0);
  if (!world || !sun) return { nearest: undefined, mean: 0, sunUp: 0 };
  return { nearest: world.id as string | undefined, mean: world.albedo!, sunUp: Math.max(0, dot(unit(from(world.position, eye)), unit(from(world.position, sun.position)))) };
}

export interface WorldAwaited { readonly id: string; readonly groundCdM2: CandelaPerM2 }
export function worldAwaited(scene: BodyScene, camera: CameraState, frames: FlightFrames): WorldAwaited | undefined {
  const { nearest, mean, sunUp } = nearestLit(scene, camera, frames);
  return nearest && worldFills(scene, camera, frames) ? { id: nearest, groundCdM2: cardLight(scene) * mean * sunUp } : undefined;
}

export function worldSeen(scene: BodyScene | null, obs: ObsState, camera: CameraState, frames: FlightFrames, chosen: Look | undefined): WorldSeen {
  const bands = { channels: channelBands(obs), z: bandRedshift(obs) }, own = lookIn(scene, obs, bands, chosen), { half, high } = viewOf(camera);
  const lit = besideLook(scene, obs, bands), shining = scene ? shiningLook(scene, obs) : undefined, thrown = scene ? thrownLook(scene, obs) : undefined;
  const bodies = scene && (lit ?? shining ?? thrown) ? bodiesFromEye(scene, camera, frames) : [], worlds = lit ? bodies.filter(body => body.lit) : [];
  const ofWorlds = worldShare(worlds, half, high), ofStars = shining ? worldShare(bodies.filter(body => !body.lit && !body.flows), half, high) : 0;
  const ofFlows = thrown ? worldShare(bodies.filter(({ flows }) => flows), half, high) : 0, flows = ofFlows > Math.max(ofWorlds, ofStars);
  const shines = ofStars > ofWorlds, share = Math.max(ofStars, ofWorlds, ofFlows), beside = flows ? thrown : shines ? shining : lit;
  return {
    own, beside, system: !!scene && !obs.exposeForGalaxy, meter: worldMeter(scene, beside ?? own, bands, obs.displayGainMult, flows ? 'flow' : shines ? 'star' : undefined),
    share, ground: groundShare(worlds, half, high),
    ...worlds.length && scene ? nearestLit(scene, camera, frames) : { mean: 0, sunUp: 0 },
  };
}
