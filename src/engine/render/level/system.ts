import { galaxySeed, placeOf, starPlace } from '../../../universe/address';
import { placeKey, type PlaceParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import type { StarSystem } from '../../../universe/systems/record';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { broken } from '../../../core/result';
import { convertVector, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { radiance } from '../../../core/physics/light/planck';
import type { BodyScene, Sphere } from '../../simulate/worlds/scene';
import { ball, ring } from '../debug-picture/sphere';
import { Shape } from '../debug-picture/scene';
import { FramesNow } from '../camera/flight/frames-now';
import { groundOf } from '../../simulate/surface/frame';
import type { Cell, WorldLevel } from './world';

export interface SystemView { scene: BodyScene; frames: FlightFrames }

export interface SystemStar extends Cell {
  chart?: ChartedBodies;
  materialize(): SystemView | undefined;
}

export interface GroundBody extends Cell {
  place?: PlaceParts;
  chart?: ChartedBodies;
  sphere: Sphere;
  system: Frame;
  own?: Frame;
  distanceM: number;
  ring: boolean;
  /** The world's picture address, for a ring that belongs to it. */
  globe?: string;
  family?: RingFamily;
  view?: { eye: Vec3; axes: [Vec3, Vec3, Vec3]; widthPx: number; heightPx: number; focalPx: number };
}

/** What lights a ring and crosses it, in metres in the system's frame. */
export interface RingFamily {
  eyeM: Vec3;
  pole: Vec3;
  suns: readonly (Pick<Sphere, 'position' | 'radiusM' | 'temperatureK'> & { key: string })[];
  moons: readonly Pick<Sphere, 'position' | 'radiusM'>[];
}

// source: ESTIMATE, a moon farther out than this casts no shadow that reaches a ring
const NEAR_RADII = 100;

function familyOf(of: Sphere, scene: BodyScene, frame: Frame, eyeM: Vec3, keyOf: (sphere: Sphere) => string | undefined): RingFamily {
  const turned = of.planet || of.spin?.axes;
  const pole = turned ? convertVector([0, 0, 1], frame, scene.frame) : of.spin?.pole ?? [0, 0, 1];
  const suns = scene.spheres.flatMap(sun => {
    const key = sun.albedo === undefined && sun.temperatureK > 0 && !sun.hole ? keyOf(sun) : undefined;
    return key ? [{ position: sun.position, radiusM: sun.radiusM, temperatureK: sun.temperatureK, key }] : [];
  });
  const moons = scene.spheres.filter(moon => moon.moon && moon !== of && Math.hypot(...moon.position.map((x, i) => x - of.position[i]!)) < NEAR_RADII * of.radiusM)
    .sort((a, b) => b.radiusM - a.radiusM || (a.id < b.id ? -1 : 1));
  return { eyeM, pole: pole as Vec3, suns, moons };
}

// source: body/shaders/trace.wgsl, radius at which land is read
const LAND_PX = 6;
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
  if (sphere.land?.made && typeof sphere.land.made === 'object' && 'site' in sphere.land.made)
    return { galaxy: frame.id, star: starPlace(sphere.land.seed, frame.offset), body: sphere.id };
}

export function systems(leastPx: ((sun: boolean) => number) | undefined, groundAvailable: boolean): WorldLevel<GroundBody, SystemStar> {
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
      const parentId = scene.frame.parent?.id;
      const galaxy = parentId === eye.frames.scene.id ? eye.address : parentId;
      const parentKey = galaxy && catalogueAddress(galaxy);
      const star = scene.of ?? (parentKey && parentKey.ok && chart?.record && eye.seed !== undefined
        ? placeOf(galaxySeed(eye.seed, parentKey.value), chart.record.spec.seed, scene.frame.offset) : undefined);
      for (const sphere of scene.spheres) {
        const own = now.frame(groundOf(scene, sphere.id)), ground = own && now.in(own.id);
        const distanceM = ground ? Math.hypot(...ground.eye) : Math.hypot(...local.eye.map((x, i) => x - sphere.position[i]!));
        const view = ground ? { eye: ground.eye.map(x => x / 1000) as Vec3, axes: ground.axes as [Vec3, Vec3, Vec3],
          widthPx: camera.width, heightPx: camera.height, focalPx } : undefined;
        const address = [parent.address, sphere.id].join('/');
        const place = galaxy && star ? { galaxy, star, body: sphere.id } : designPlace(scene.frame, sphere);
        const body = { address, place, pictureKey: place && placeKey(place), chart, sphere, own, view, system: scene.frame, distanceM, ring: false };
        const resolved = sphere.radiusM * focalPx >= distanceM * ballPx(sphere.albedo === undefined, chart);
        chart?.spheres.set(sphere.id, sphere);
        if (resolved) chart?.resolved.add(sphere.id);
        yield body;
        if (own && sphere.ring && resolved) {
          const keyOf = (sun: Sphere) => galaxy && star ? placeKey({ galaxy, star, body: sun.id }) : undefined;
          yield { ...body, address: address + '/ring', pictureKey: undefined, ring: true, globe: body.pictureKey,
            family: familyOf(sphere, scene, own, local.eye as Vec3, keyOf) };
        }
      }
    },
    size({ sphere, distanceM, ring }) {
      const radiusM = ring ? sphere.ring!.outer : sphere.radiusM;
      const patchable = !ring && !!(sphere.land || sphere.planet?.giant);
      return { radiusM, distanceM, errorM: patchable ? radiusM / LAND_PX : 0 };
    },
    children: body => groundAvailable && body.view && !body.ring && (body.sphere.land || body.sphere.planet?.giant) ? ['ground'] : [],
    flat({ sphere, chart, system, own, ring: isRing }, _, out, radiusPx) {
      if (chart && !isRing && !chart.resolved.has(sphere.id)) return;
      const { position, radiusM } = sphere;
      const sun = sphere.albedo === undefined, colour = sun ? heatColour(sphere.temperatureK) : planetColour;
      if (!chart && !isRing && radiusPx < ballPx(sun)) {
        if (out.litStars && sun && sphere.temperatureK > 0 && !sphere.hole)
          out.spectra.put(out.marks.count, 1, undefined, 0, sphere.temperatureK, radiusM);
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
