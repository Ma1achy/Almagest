import { WORLD_GLOBE_START_PX } from '../../run/level/field-levels';
import { figureBoundsM } from '../../../makers/cosmos/strange/radius';
import { starPlace, type StarPlace } from '../../../universe/address';
import { placeKey, placeParts, type PlaceParts } from '../../../universe/address/place-key';
import type { StarSystem } from '../../../universe/systems/record';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { broken } from '../../../core/result';
import type { UnitInterval } from '../../../core/units';
import type { Frame, Vec3 } from '../../../core/physics/frames/coordinates';
import { radiance } from '../../../core/physics/light/planck';
import type { BodyScene, Sphere } from '../../simulate/worlds/scene';
import { ball, ring } from '../debug-picture/surface/sphere';
import { Shape } from '../debug-picture/scene';
import { FramesNow } from '../camera/flight/frames-now';
import { groundOf } from '../../simulate/surface/frame';
import type { Cell, Eye, WorldLevel } from './world';

export interface SystemView { scene: BodyScene; frames: FlightFrames }

export interface SystemStar extends Cell {
  chart?: ChartedBodies;
  materialize(): SystemView | undefined;
}

export const isSystemStar = (cell: Cell): cell is SystemStar => 'materialize' in cell;

export interface GroundBody extends Cell {
  place?: PlaceParts;
  chart?: ChartedBodies;
  sphere: Sphere;
  system: Frame;
  own?: Frame;
  distanceM: number;
  ring: boolean;
  readonly suns?: readonly Sphere[];
  readonly groundShown?: UnitInterval;
  view?: { eye: Vec3; axes: [Vec3, Vec3, Vec3]; widthPx: number; heightPx: number; focalPx: number };
}

const centre: Vec3 = [0, 0, 0];
export const planetColour = 0xffffac68;
// source: minimum width requested for the bare system marks
export const systemMarkPx = 5;

export interface ChartedBodies {
  record?: StarSystem;
  spheres: Map<string, Sphere>;
  resolved: Set<string>;
}

export function heatColour(temperatureK: number) {
  // source: film's sRGB samples in micrometres, white near 6500 K and display gamma 2.2
  const linear = [.612, .549, .464].map(um => radiance(temperatureK, um) / radiance(6500, um));
  const most = Math.max(...linear);
  return linear.reduce((ink, x, i) => (ink | Math.round(255 * (x / most) ** (1 / 2.2)) << (8 * i)) >>> 0, 0xff000000);
}

export function designPlace(frame: Frame, sphere: Sphere): PlaceParts | undefined {
  if (sphere.land && sphere.groundDesign)
    return { galaxy: frame.id, star: starPlace(sphere.land.seed, frame.offset), body: sphere.id };
}

export function galaxyOfSystem({ frame: { parent } }: SystemView['scene'], { frames, address }: Eye): string | undefined {
  return parent?.id === frames.scene.id ? address : parent?.id;
}

// source: session/star-systems/placement.ts, the frame of a system that has an address is named by it
export function starOfSystem({ of, frame }: SystemView['scene']): StarPlace | undefined {
  if (of) return of;
  const parts = placeParts(frame.id);
  if (!parts.ok) return;
  return parts.value.star;
}

export function systems(leastPx: ((sun: boolean) => number) | undefined, groundAvailable: boolean, groundShown?: (body: string) => UnitInterval): WorldLevel<GroundBody, SystemStar> {
  const opens = (body: GroundBody) => groundAvailable && !!body.view && !body.ring && !!(body.sphere.land || body.sphere.planet?.giant), comes = ({ groundShown: shown = 1 }: GroundBody) => shown < 1;
  const ballPx = (sun: boolean, chart?: ChartedBodies) => chart ? systemMarkPx / 2 : leastPx ? leastPx(sun) / 2 : 1;
  return {
    steady: true,
    *here(parent, eye) {
      const made = parent.materialize();
      if (!made) return;
      const { scene, frames } = made, { chart } = parent;
      const { camera, focalPx } = eye;
      const now = new FramesNow(camera, frames, scene.time);
      const local = now.in(scene.frame.id);
      if (!local) broken('Supply the system frame');
      const galaxy = galaxyOfSystem(scene, eye), star = starOfSystem(scene);
      const suns = scene.spheres.filter(({ albedo, temperatureK, hole }) => albedo === undefined && temperatureK > 0 && !hole);
      for (const sphere of scene.spheres) {
        const own = now.frame(groundOf(scene, sphere.id)), ground = own && now.in(own.id);
        const distanceM = ground ? Math.hypot(...ground.eye) : Math.hypot(...local.eye.map((x, i) => x - sphere.position[i]!));
        const view = ground ? { eye: ground.eye.map(x => x / 1000) as Vec3, axes: ground.axes as [Vec3, Vec3, Vec3],
          widthPx: camera.width, heightPx: camera.height, focalPx } : undefined;
        const address = [parent.address, sphere.id].join('/');
        const place = galaxy && star ? { galaxy, star, body: sphere.id } : designPlace(scene.frame, sphere);
        const body = { address, place, pictureKey: place && placeKey(place), chart, sphere, own, view, system: scene.frame, distanceM, ring: false, suns, groundShown: groundShown?.([parent.address, sphere.id].join('/')) };
        const resolved = sphere.radiusM * focalPx >= distanceM * ballPx(sphere.albedo === undefined, chart);
        chart?.spheres.set(sphere.id, sphere);
        if (resolved) chart?.resolved.add(sphere.id);
        yield body;
        if (own && sphere.ring && resolved) yield { ...body, address: address + '/ring', pictureKey: undefined, ring: true };
      }
    },
    size({ sphere, distanceM, ring }) {
      const figure = sphere.land?.datum?.figure;
      const radiusM = ring ? sphere.ring!.outer : figure ? figureBoundsM(figure).high : sphere.radiusM;
      const patchable = !ring && !!(sphere.land || sphere.planet?.giant);
      return { radiusM, distanceM, errorM: patchable ? radiusM / WORLD_GLOBE_START_PX : 0 };
    },
    children: body => opens(body) && !comes(body) ? ['ground'] : [],
    // source: OURS, a body stands until its ground has passed in over it
    attached: body => opens(body) && comes(body) ? ['ground'] : [],
    flat({ sphere, chart, system, own, ring: isRing }, _, out, radiusPx) {
      if (chart && !isRing && !chart.resolved.has(sphere.id)) return;
      const { position, radiusM } = sphere;
      const sun = sphere.albedo === undefined, colour = sun ? heatColour(sphere.temperatureK) : planetColour;
      if (!chart && !isRing && radiusPx < ballPx(sun)) {
        if (out.litStars && sun && sphere.temperatureK > 0 && !sphere.hole)
          out.spectra.put(out.space(system), position, out.marksLayer('marks') ? out.marks.count : 0xffffffff, 1, undefined, 0, sphere.temperatureK, radiusM);
        out.mark(out.space(system), ...position, colour, 0, leastPx?.(sun) ?? 3, Shape.disc, 2 * radiusM);
        return;
      }
      if (!out.marksLayer('patches')) return;
      const frame = out.space(own ?? system);
      // source: flat-sphere, sagitta of a circular arc, with the original mesh limit
      const side = Math.min(64, Math.max(2, Math.ceil(Math.sqrt(radiusPx))));
      if (isRing) ring(out, frame, sphere.ring!.inner, sphere.ring!.outer, 8 * side, sphere.planet || sphere.spin?.axes ? undefined : sphere.spin?.pole);
      else ball(out, frame, own ? centre : position, radiusM, colour, side, sphere.land?.datum);
    },
  };
}
