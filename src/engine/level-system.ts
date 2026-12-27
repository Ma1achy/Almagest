import type { Frame, Vec3 } from '../core/camera/frames';
import { radiance } from '../core/light/planck';
import type { BodyScene, Sphere } from './worlds/scene';
import { ball, ring } from './debug-picture/sphere';
import { Shape } from './debug-picture/scene';
import { FramesNow } from './things/items';
import { groundOf } from './surface/frame';
import type { Cell, WorldLevel } from './world-level';

export interface GroundBody extends Cell {
  sphere: Sphere;
  system: Frame;
  own?: Frame;
  distanceM: number;
  ring: boolean;
  view?: { eye: Vec3; axes: [Vec3, Vec3, Vec3]; widthPx: number; heightPx: number; focalPx: number };
}

// source: body/shaders/trace.wgsl, radius at which land is read
const LAND_PX = 6;
const centre: Vec3 = [0, 0, 0];
export const planetColour = 0xffffac68;
// source: minimum width requested for the bare system marks
export const systemMarkPx = 5;

export interface ChartedBodies {
  spheres: Map<string, Sphere>;
  resolved: Set<string>;
}

export function heatColour(temperatureK: number) {
  // source: film's sRGB samples in micrometres, white near 6500 K and display gamma 2.2
  const linear = [.612, .549, .464].map(um => radiance(temperatureK, um) / radiance(6500, um));
  const most = Math.max(...linear);
  return linear.reduce((ink, x, i) => (ink | Math.round(255 * (x / most) ** (1 / 2.2)) << (8 * i)) >>> 0, 0xff000000);
}

/** `leastPx`: width of the mark that stands for a ball smaller than it; without it a ball is one from a pixel's radius on. */
export function systems(scene: BodyScene | null, leastPx?: (sun: boolean) => number, charts?: ReadonlyMap<string, ChartedBodies>): WorldLevel<GroundBody> {
  const chart = scene && charts?.get(scene.frame.id);
  const ballPx = (sun: boolean) => chart ? systemMarkPx / 2 : leastPx ? leastPx(sun) / 2 : 1;
  return {
    steady: true,
    *here(_, eye) {
      if (!scene) return;
      const { camera, frames, focalPx } = eye;
      const now = new FramesNow(camera, frames, scene.time);
      const local = now.in(scene.frame.id);
      if (!local) throw Error('Supply the system frame');
      for (const sphere of scene.spheres) {
        const own = now.frame(groundOf(scene, sphere.id)), ground = own && now.in(own.id);
        const distanceM = ground ? Math.hypot(...ground.eye) : Math.hypot(...local.eye.map((x, i) => x - sphere.position[i]!));
        const view = ground ? { eye: ground.eye.map(x => x / 1000) as Vec3, axes: ground.axes as [Vec3, Vec3, Vec3],
          widthPx: camera.width, heightPx: camera.height, focalPx } : undefined;
        const address = [eye.address, scene.frame.id, sphere.id].join('/');
        const body = { address, sphere, own, view, system: scene.frame, distanceM, ring: false };
        const resolved = sphere.radiusM * focalPx >= distanceM * ballPx(sphere.albedo === undefined);
        chart?.spheres.set(sphere.id, sphere);
        if (resolved) chart?.resolved.add(sphere.id);
        yield body;
        if (own && sphere.ring && resolved) yield { ...body, address: address + '/ring', ring: true };
      }
    },
    size({ sphere, distanceM, ring }) {
      const radiusM = ring ? sphere.ring!.outer : sphere.radiusM;
      const patchable = !ring && !!(sphere.land || sphere.planet?.giant);
      return { radiusM, distanceM, errorM: patchable ? radiusM / LAND_PX : 0 };
    },
    children: body => body.view && !body.ring && (body.sphere.land || body.sphere.planet?.giant) ? ['ground'] : [],
    flat({ sphere, system, own, ring: isRing }, _, out, radiusPx) {
      if (chart && !isRing && !chart.resolved.has(sphere.id)) return;
      const { position, radiusM } = sphere;
      const sun = sphere.albedo === undefined, colour = sun ? heatColour(sphere.temperatureK) : planetColour;
      if (!chart && !isRing && radiusPx < ballPx(sun)) {
        out.mark(out.space(system), ...position, colour, 0, leastPx?.(sun) ?? 3, Shape.disc, 2 * radiusM);
        return;
      }
      const frame = out.space(own ?? system);
      // source: flat-sphere, sagitta of a circular arc, with the original mesh limit
      const side = Math.min(64, Math.max(2, Math.ceil(Math.sqrt(radiusPx))));
      if (isRing) ring(out, frame, sphere.ring!.inner, sphere.ring!.outer, 8 * side, sphere.planet || sphere.spin?.axes ? undefined : sphere.spin?.pole);
      else ball(out, frame, own ? centre : position, radiusM, colour, side);
    },
  };
}
