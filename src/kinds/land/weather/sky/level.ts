import { alongAxes } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { direction, faceOf, levelForCellM, texelM } from '../../../../core/math/geometry/cube';
import { add, dot, len, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { convert, convertVector, type Frame } from '../../../../core/physics/frames/coordinates';
import { cameraRowsFromQuaternion } from '../../../../engine/render/camera/flight/orientation';
import { cameraQuaternion } from '../../../../engine/render/camera/flight/state';
import type { Eye, WorldLevel } from '../../../../engine/render/level/world';
import type { VolumeSpace } from '../../../../engine/render/volume/march/layout';
import { sayFault } from '../../../../universe/address/faces';
import { placeKey } from '../../../../universe/address/place-key';
import type { Atmosphere } from '../columns/levels';
import type { skiesAhead } from './ahead';
import type { skyTurns } from './turns';
import type { Passing } from '../../../../engine/run/level/passing';
import { looksAhead, ROOMY_BYTES, setAt } from './plan';

// source: OURS, the middle of the pages follows the eye in steps of a thirtieth of the finest page's half width, and turns with it in steps of 30 degrees
const LEAST_STEP_M = 2000, STEP_OF_HEIGHT = 0.1, BEARINGS = 12;

function galaxyOf(frame: Frame): Frame {
  let at = frame;
  while (at.kind !== 'galaxy' && at.parent) at = at.parent;
  return at;
}

function snapped(eyeM: Vector3, radiusM: number, heightM: number): Vector3 {
  const cellM = texelM(radiusM, levelForCellM(radiusM, Math.max(LEAST_STEP_M, STEP_OF_HEIGHT * heightM)));
  const { face, u, v } = faceOf(eyeM), snap = (x: number) => Math.round(x * radiusM / cellM) * cellM / radiusM;
  return direction(face, snap(u), snap(v));
}

function looking(eye: Eye, own: Frame): Vector3 {
  const rows = cameraRowsFromQuaternion(cameraQuaternion(eye.camera));
  return convertVector([-rows[6]!, -rows[7]!, -rows[8]!], galaxyOf(own), own) as Vector3;
}

function bearing(ahead: Vector3, up: Vector3): Vector3 {
  const east = unit(Math.hypot(up[0], up[1]) > 1e-6 ? [-up[1], up[0], 0] : [0, 1, 0]);
  const north: Vector3 = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
  const turn = 2 * Math.PI / BEARINGS, angle = turn * Math.round(Math.atan2(dot(ahead, east), dot(ahead, north)) / turn);
  return unit(add(scale(north, Math.cos(angle)), east, Math.sin(angle)));
}

export type SkyBody = Pick<Atmosphere, 'address' | 'place' | 'own' | 'radiusM' | 'toBall'>;

export function skyLevel(skies: ReturnType<typeof skiesAhead>, drawn: Map<string, object>, tell: (message: string) => void, turns: ReturnType<typeof skyTurns>, volumeBytes = 0, passing?: Passing): WorldLevel<SkyBody, SkyBody> {
  return {
    here: atmosphere => [{ ...atmosphere, address: atmosphere.address + ' sky' }],
    size({ own, radiusM, toBall }, eye) {
      return { distanceM: Math.max(0, len(alongAxes([...convert(eye.at, own).offset], toBall)) - radiusM), radiusM, errorM: 0 };
    },
    children: () => [],
    flat({ address, place, own, radiusM, toBall }, eye, out, radiusPx) {
      const eyeM = alongAxes([...convert(eye.at, own).offset], toBall), heightM = Math.max(0, len(eyeM) - radiusM), set = setAt(heightM / 1000);
      const forward = (looksAhead(set) || skies.chipColumns) && eye.camera ? looking(eye, own) : undefined;
      const view = forward && skies.chipColumns ? {
        eyeKm: scale(eyeM, 1 / 1000), ahead: unit(alongAxes(forward, toBall)),
        halfAngleCos: eye.focalPx / Math.hypot(eye.focalPx, eye.camera.width / 2, eye.camera.height / 2),
      } : undefined;
      const up = snapped(eyeM, radiusM, heightM), ahead = forward && looksAhead(set) ? bearing(forward, up) : up;
      const world = placeKey(place), waiting = turns.waiting(address, skies.held.get(world)?.stands?.value);
      const sky = skies.need(world, eye.time, { up, ahead, set, ...volumeBytes >= ROOMY_BYTES && { roomy: true } }, radiusPx, { radiusKm: radiusM / 1000, pixelKm: heightM / 1000 / eye.focalPx, view, waiting });
      const fault = skies.fault(world);
      if (fault && fault.kind !== 'nothing-there') tell(sayFault(fault));
      if (!sky?.ok || !sky.value) return;
      drawn.set(address, { set, up, ahead });
      const index = out.space(own), space: Partial<VolumeSpace> = out.spaces[index]!, { volumes, share } = turns.of(address, sky.value, passing, volumeBytes >= ROOMY_BYTES);
      if (space.volumes) space.volumes.push(...volumes);
      else out.spaces[index] = { ...out.spaces[index]!, volumes: [...volumes] } as VolumeSpace;
      (out.spaces[index] as VolumeSpace).cloudsTurned = share;
    },
  };
}
