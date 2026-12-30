import { convert, positionAt } from '../../core/physics/frames/coordinates';
import { Reframed, samePlacement } from '../../core/physics/frames/reframe';
import { succeeded } from '../../core/result';
import { GalaxyRide, ridesGalaxy } from '../../engine/render/camera/flight/follow';
import { cameraFocalPx, cameraPlace } from '../../engine/render/camera/flight/state';
import { STELLAR_RADIUS } from '../../engine/render/debug-picture/view';
import type { BareRequest, GalaxyTime } from '../../engine/render/frame/choice';
import { OPEN_PX } from '../../engine/render/level/galaxies';
import type { BodyScene } from '../../engine/simulate/worlds/scene';
import type { OpenGalaxies } from './galaxies';

export function galaxyPicture(galaxies: OpenGalaxies, request: BareRequest, bodies?: BodyScene | null) {
  const { address, camera, frames } = request, at = cameraPlace(camera, frames);
  if (frames.scene.kind === 'universe' || !address) return { request };
  const bound = ridesGalaxy(camera, at, frames.scene);
  const radiusPx = STELLAR_RADIUS * cameraFocalPx(camera) / Math.hypot(...convert(at, frames.scene).offset);
  const resolves = radiusPx > OPEN_PX;
  const axes = galaxies.prepareFrame(address, resolves ? radiusPx : undefined);
  if (!axes) return { request };
  if (!axes.ok) return { request, time: axes };
  const { frame, params, epoch } = resolves ? galaxies.shown(address)! : axes.value;
  const time: GalaxyTime = succeeded({ frame, params, epoch });
  const ahead = bound && frame !== axes.value.frame ? positionAt(axes.value.frame, [0, 0, 0]) : undefined;
  if (samePlacement(frames.scene, frame)) return { request, time, ahead };
  const moved = new Reframed(frame), along = new GalaxyRide().move(camera, frames, moved);
  return { time, ahead, request: { ...request, camera: along, frames: moved.flight(frames),
    ...bodies && { bodies: { ...bodies, frame: moved.frame(bodies.frame) } } } };
}
