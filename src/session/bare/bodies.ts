import { cameraFocalPx, type CameraState, type FlightFrames } from '../../core/camera';
import { direction } from '../../core/cube';
import type { Vec3 } from '../../core/frames';
import { radiance } from '../../core/planck';
import { globeOf, mapNote, type MapNote } from '../../kinds/planet/living/relief';
import type { BodyScene } from '../../engine/body/scene';
import type { Jobs } from '../../engine/jobs';
import { FlatGround, grid, patchMaker, SIDE, type GroundDelivery, type PatchView } from './ground';
import { FlatScene, Shape } from '../../engine/flat-scene';
import { FramesNow } from '../../engine/items';
import { inFrame, standing } from '../../engine/stand';
import { groundOf } from '../../engine/surface/frame';

// source: body/shaders/trace.wgsl, radius at which land is read
const LAND_PX = 6;
const centre: Vec3 = [0, 0, 0];
export const planetColour = 0xffffac68;

export function heatColour(temperatureK: number) {
  // source: film's sRGB samples in micrometres, white near 6500 K and display gamma 2.2
  const linear = [.612, .549, .464].map(um => radiance(temperatureK, um) / radiance(6500, um));
  const most = Math.max(...linear);
  return linear.reduce((ink, x, i) => (ink | Math.round(255 * (x / most) ** (1 / 2.2)) << (8 * i)) >>> 0, 0xff000000);
}

export function ball(out: FlatScene, frame: number, at: Vec3, radiusM: number, colour: number, side: number) {
  for (let face = 0; face < 6; face++) {
    const points: Vec3[] = [];
    for (let y = 0; y <= side; y++) for (let x = 0; x <= side; x++) {
      const d = direction(face, 2 * x / side - 1, 2 * y / side - 1);
      points.push([at[0] + radiusM * d[0], at[1] + radiusM * d[1], at[2] + radiusM * d[2]]);
    }
    grid(out, frame, points, side, colour);
  }
}

export function ring(out: FlatScene, frame: number, innerM: number, outerM: number, steps: number, pole?: Vec3) {
  const turn = pole && standing(pole.map(x => x / Math.hypot(...pole)) as Vec3);
  const inPlane = (x: number, y: number): Vec3 => turn ? inFrame(turn, [x, y, 0]) as Vec3 : [x, y, 0];
  let inside = inPlane(innerM, 0), outside = inPlane(outerM, 0);
  for (let i = 1; i <= steps; i++) {
    const angle = i * 2 * Math.PI / steps, x = Math.cos(angle), y = Math.sin(angle);
    const a = inPlane(innerM * x, innerM * y), b = inPlane(outerM * x, outerM * y);
    out.triangle(frame, inside, outside, a, 0xffcedae5);
    out.triangle(frame, outside, b, a, 0xffcedae5);
    inside = a; outside = b;
  }
}

export class FlatBodies {
  private grounds = new Map<string, FlatGround>();
  late = 0;
  patches = 0;
  error = '';
  constructor(private readonly wake: (page?: GroundDelivery, map?: MapNote) => void, private readonly jobs?: Jobs) {}

  draw(out: FlatScene, camera: CameraState, frames: FlightFrames, scene: BodyScene | null, patches?: PatchView) {
    const keep = new Set<string>();
    this.late = this.patches = 0;
    this.error = '';
    if (scene) {
      const now = new FramesNow(camera, frames, scene.time), focalPx = cameraFocalPx(camera);
      const system = out.space(scene.frame), eye = now.in(scene.frame.id)!.eye;
      for (const sphere of scene.spheres) {
        const { position, radiusM, land } = sphere;
        const own = now.frame(groundOf(scene, sphere.id)), inGround = own && now.in(own.id);
        const distanceM = inGround ? Math.hypot(...inGround.eye) : Math.hypot(position[0] - eye[0], position[1] - eye[1], position[2] - eye[2]);
        const radiusPx = radiusM * focalPx / distanceM;
        const sun = sphere.albedo === undefined;
        const colour = sun ? heatColour(sphere.temperatureK) : planetColour;
        const leastPx = patches ? sun ? 9 : 6 : 3;
        if (radiusPx < (patches ? leastPx / 2 : 1)) {
          out.mark(system, ...position, colour, 0, leastPx, Shape.disc, 2 * radiusM);
          continue;
        }
        const frame = own ? out.space(own) : system, at = own ? centre : position;
        // source: sagitta, a circular arc of angle a departs from its chord by radius * (1 - cos(a/2))
        const side = Math.min(64, Math.max(2, Math.ceil(Math.sqrt(radiusPx))));
        if (sphere.ring && own) ring(out, frame, sphere.ring.inner, sphere.ring.outer, 8 * side, sphere.planet || sphere.spin?.axes ? undefined : sphere.spin?.pole);
        if (!land || !own || !inGround || radiusPx <= LAND_PX) {
          ball(out, frame, at, radiusM, colour, side);
          continue;
        }
        const key = JSON.stringify([own.id, radiusM, land]);
        keep.add(key);
        let ground = this.grounds.get(key);
        if (!ground) {
          if (land.planet) {
            globeOf(land.planet, radiusM);
            const map = mapNote(land, radiusM);
            if (map) this.wake(undefined, map);
          }
          ground = new FlatGround(land, radiusM, this.wake, patches && patchMaker(SIDE, this.jobs));
          this.grounds.set(key, ground);
        }
        ground.draw(out, frame, { eye: inGround.eye.map(x => x / 1000) as Vec3, axes: inGround.axes as [Vec3, Vec3, Vec3],
          widthPx: camera.width, heightPx: camera.height, focalPx }, patches);
        this.patches += ground.count;
        this.late += ground.late;
        this.error ||= ground.error;
      }
    }
    for (const [key, g] of this.grounds) if (!keep.has(key)) { g.close(); this.grounds.delete(key); }
  }
}
