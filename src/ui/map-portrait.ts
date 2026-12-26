import { pack, toward } from '../photometric/body/maps/flat';
import { ringsOf } from '../photometric/body/rings/record';
import { LAM } from '../photometric/body/rings/systems';
import { encode, type RGB } from '../photometric/observe/dark-matter-look';
import { starKind } from '../search/find';
import type { MapShip } from '../session/system-map';
import { bodyOf, type Body, type StarSystem } from '../universe/systems/record';
import type { Sphere } from '../photometric/body/scene';
import { limitColours } from './map-pixels';
import { portraitLight, sceneLight } from './map-colours';
import { craftShape } from './map-craft';
import { readSurface, surfaceOf } from './map-surfaces';
import { BLACK } from './screen';

export const portraitSizes = [9, 15, 23, 64] as const;
export type PortraitSize = typeof portraitSizes[number];
export interface PortraitJob { system: StarSystem; id: string; ship?: MapShip; colour: number }
type SceneBody = Pick<Sphere, 'id' | 'radiusM' | 'spin' | 'temperatureK' | 'albedo' | 'reflects' | 'land' | 'planet' | 'ring'>;
type FaceBody = Partial<Pick<Body, 'make'>> & Pick<Body, 'id' | 'kind' | 'radius' | 'ring' | 'tilt' | 'lean' | 'day' | 'turn' | 'temperature' | 'gone' | 'locked' | 'orbit'>;
export interface SceneJob { id: string; sphere: SceneBody; colour: number }
export interface Portrait {
  tiles: Map<PortraitSize, Uint32Array[]>;
  skin?: Uint32Array;
  body?: FaceBody;
  rings?: Uint32Array;
  colour: number;
}
const rows = 64, width = 2 * rows;
const pixel = (rgb: RGB, light: number) => pack(rgb.map(x => encode(Math.min(1, x * light))) as RGB);

function ringColours(b: FaceBody, opening: number) {
  const ring = b.ring!, { sheets } = ringsOf(ring, b.radius);
  const out = new Uint32Array(width);
  for (let i = 0; i < width; i++) {
    const r = (ring.inner + (ring.outer - ring.inner) * (i + .5) / width) / b.radius;
    for (const s of sheets) {
      const k = Math.round((r - s.r0) / s.dr), depth = s.tau[k];
      if (!depth) continue;
      const rgb = [5, 4, 2].map(j => s.w[k * LAM.length + j]!) as RGB;
      out[i] = pixel(rgb, 1 - Math.exp(-depth / Math.abs(opening)));
    }
  }
  return out;
}

function star(b: FaceBody, size: number, colour: number, light: RGB) {
  const kind = starKind(b), hole = b.make === 'hole' || kind === 'black hole', neutron = kind === 'neutron star';
  const half = (size - 1) / 2, radius = half * (neutron ? .38 : kind === 'giant star' ? .87 : .64);
  const dots = new Uint32Array(size * size);
  for (let i = 0; i < dots.length; i++) {
    const x = i % size - half, y = Math.floor(i / size) - half, r = Math.hypot(x, y);
    if (hole || neutron) {
      if (r <= radius + .5) dots[i] = r >= radius - 1 ? pixel(light, 1) : BLACK;
      else if (hole && Math.abs(y + .24 * x) < .75) dots[i] = colour;
    } else if (r <= radius) dots[i] = pixel(light, r < radius * .8 ? 1 : .78);
    else if (r <= half) {
      const alpha = Math.round(255 * (radius / r) ** 4);
      dots[i] = (((size === 64 ? pixel(light, 1) : colour) & 0xffffff) | alpha << 24) >>> 0;
    }
  }
  return dots;
}

function sceneBody(b: SceneBody): FaceBody {
  const [x, y, z] = b.spin?.pole ?? [0, 0, 1];
  return {id: b.id, radius: b.radiusM, ring: b.ring, temperature: b.temperatureK,
    kind: b.albedo === undefined ? 'star' : 'planet',
    tilt: Math.atan2(Math.hypot(x, y), z), lean: Math.atan2(y, x), turn: 0,
    day: b.spin && isFinite(b.spin.periodS) ? b.spin.periodS : 0, locked: false, orbit: null};
}

export function makePortrait(job: PortraitJob | SceneJob): Portrait {
  const {id, colour} = job, ship = 'system' in job && job.ship;
  const record = 'system' in job ? bodyOf(job.system, id) : undefined;
  const b = 'sphere' in job ? sceneBody(job.sphere) : record;
  const out: Portrait = { tiles: new Map(), colour, body: b };
  if (b && b.kind !== 'star') {
    const read = 'system' in job ? surfaceOf(job.system, record!)
      : readSurface(sceneLight(job.sphere), b.radius, job.sphere.land, job.sphere.planet);
    const skin = out.skin = new Uint32Array(rows * width * 4);
    if (b.ring) out.rings = ringColours(b, Math.sin(b.lean) * Math.sin(b.tilt));
    for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
      const sample = read(toward(90 - 180 * (y + .5) / rows, 360 * (x + .5) / width), x, y);
      for (let level = 0; level < 4; level++) {
        const light = level / 3;
        const ink = Array.isArray(sample) ? pixel(sample, light)
          : pixel(sample.ground.map((c, k) => c * light + sample.glow[k]!) as RGB, 1);
        skin[4 * (x + y * width) + level] = ink;
      }
    }
  }
  for (const size of portraitSizes) {
    if (ship) out.tiles.set(size, [craftShape(ship, size).map(p => p ? colour : 0)]);
    else if (b?.kind === 'star') out.tiles.set(size, [star(b, size, colour, 'system' in job ? portraitLight(record!) : sceneLight(job.sphere))]);
    else if (size !== 64) out.tiles.set(size, Array.from({ length: 16 }, (_, i) => limitColours(projectPortrait(out, size, i, b!.turn), size === 9 ? 6 : 12, colour)));
  }
  return out;
}

export function projectPortrait(face: Portrait, size: number, direction: number, turn: number) {
  const b = face.body!, half = (size - 1) / 2, comet = b.kind === 'comet', ring = b.ring;
  const outer = ring ? ring.outer / b.radius : 1, inner = ring ? ring.inner / b.radius : 1;
  const radius = (half - .5) / outer * (comet ? .5 : 1);
  // source: orbit.ts equator, seen along the second orbital axis
  const opening = Math.sin(b.lean) * Math.sin(b.tilt), rise = Math.sqrt(1 - opening ** 2);
  const tilt = Math.atan2(Math.cos(b.lean) * Math.sin(b.tilt), Math.cos(b.tilt));
  const cs = Math.cos(tilt), sn = Math.sin(tilt);
  const sun = direction * Math.PI / 8, sx = Math.cos(sun), sy = Math.sin(sun);
  const dots = new Uint32Array(size * size);
  for (let i = 0; i < dots.length; i++) {
    const x = i % size - half, y = Math.floor(i / size) - half;
    const across = (cs * x + sn * y) / radius, down = (cs * y - sn * x) / radius;
    const r = Math.hypot(x, y), depth = 1 - (r / radius) ** 2;
    if (comet && r > radius) {
      const away = -(x * sx + y * sy), side = Math.abs(x * sy - y * sx);
      if (away > 0 && side < .5 + .2 * away) dots[i] = ((face.colour & 0xffffff) | Math.round(255 * (1 - away / size)) << 24) >>> 0;
    }
    if (ring && (depth < 0 || down * opening > 0)) {
      const radial = Math.hypot(across, down / Math.max(.5 / radius, Math.abs(opening)));
      const at = (radial - inner) / (outer - inner);
      if (at >= 0 && at < 1) dots[i] = face.rings![Math.floor(at * width)]!;
      if (dots[i]) continue;
    }
    if (depth < 0) {
      if (size < 64 && r <= radius + 1) dots[i] = face.colour;
      continue;
    }
    const z = Math.sqrt(depth);
    const u = (Math.atan2(across, z * rise + down * opening) / (2 * Math.PI) + turn + 2) % 1;
    const v = .5 + Math.asin(Math.max(-1, Math.min(1, down * rise - z * opening))) / Math.PI;
    const light = ((x * sx + y * sy) / radius + z) / Math.SQRT2;
    const level = Math.round(3 * Math.max(0, light));
    const col = Math.floor(width * u), row = Math.min(rows - 1, Math.floor(rows * v));
    dots[i] = face.skin![4 * (row * width + col) + level]!;
  }
  return dots;
}
