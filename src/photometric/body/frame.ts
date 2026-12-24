/** What the body pass needs for one picture, from the system and the camera in double precision. Layouts: body/light.wgsl. */
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, type CameraState, type FlightFrames } from '../../core/camera';
import { commonFrame, convert, convertVector, sameFrame, type Frame } from '../../core/frames';
import { dayOf, type Day } from './warm';
import { radiance } from './planck';
import { AU_M, limbDarkening, sentAt, type BodyScene, type Sphere } from './scene';
import { farAt } from './hole/far';
import { gravityM } from './hole/index';
import { leaves } from './star';
import { COARSE_STRIPS, STRIPS, lightAt, type CoverSeen, type Lit, type SourceSeen, type V3 } from './light';

export const BALL_FLOATS = 32, SOURCE_FLOATS = 8;
const each = (f: (i: number) => number): V3 => [f(0), f(1), f(2)];

/** Per channel, the observed wavelengths (um) it adds up and their weights (spectra.ts channelBands). */
export interface Bands { channels: [um: number, weight: number][][]; z: number }
export interface BodyFrame {
  /** Spheres from the nearest outward, as drawn; `pairs` and `cover` count by this order. */
  order: Sphere[];
  eyeKm: V3[];
  balls: Float32Array; sources: Float32Array; pairs: Float32Array; cover: Uint32Array;
  sourceRow: number[];
  /** The lit spheres and their days, by name: the layers of their heat in the shader's maps (`Ball.warm`). */
  days: { sphere: Sphere; day: Day }[];
  /** Eye to the middle of the system and the radius holding all of it, m. */
  distanceM: number; extentM: number;
  /** The picture, pixels. */
  width: number; height: number; focal: number;
  /** A direction of the system's axes on the view axes. */
  view: (v: readonly number[]) => V3;
}

const sentIn = (table: NonNullable<Sphere['reflects']>, bands: Bands): V3 => each(c => {
  const all = bands.channels[c]!.reduce((a, [, w]) => a + w, 0);
  return all ? bands.channels[c]!.reduce((a, [um, w]) => a + w * sentAt(table, um / (1 + bands.z)), 0) / all : 0;
});

/** Can `cover` stand between a point of `body` and a point of `star`? A tube from one sphere to the other. */
function between(body: Sphere, star: Sphere, cover: Sphere): boolean {
  const to = each(i => star.position[i]! - body.position[i]!), at = each(i => cover.position[i]! - body.position[i]!);
  const d = Math.hypot(...to), t = (to[0] * at[0] + to[1] * at[1] + to[2] * at[2]) / d;
  if (t < -cover.radiusM - body.radiusM || t > d) return false;
  const off = Math.hypot(...each(i => at[i]! - to[i]! * t / d)), s = Math.max(0, t / d);
  return off < 1.01 * (body.radiusM * (1 - s) + star.radiusM * s + cover.radiusM);
}

/** The picture's right and down and the way back from it, on the axes of a frame. */
export function viewAxes(camera: CameraState, frames: FlightFrames, to: Frame): V3[] {
  const rows = cameraRotationMatrix(camera);
  return [0, 3, 6].map(k => {
    const v = convertVector([rows[k]!, rows[k + 1]!, rows[k + 2]!], frames.scene, to), l = Math.hypot(...v);
    return each(i => v[i]! / l);
  });
}

/** The suns by the light in these bands at the middle of what is lit, then by name, and the lit spheres with their days, by name: the order of the list never matters. */
export function lighting(scene: BodyScene, bands: Bands) {
  const light = (s: Sphere) => each(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(s.temperatureK, um, bands.z), 0));
  const byName = [...scene.spheres].sort((a, b) => a.id < b.id ? -1 : 1), lit = byName.filter(s => s.albedo !== undefined), mid = each(i => lit.reduce((a, s) => a + s.position[i]! / lit.length, 0));
  const stars = byName.filter(s => s.albedo === undefined).map(sphere => {
    const flux = each(c => Math.PI * light(sphere)[c]! * (sphere.radiusM / AU_M) ** 2);
    return { sphere, flux, strength: Math.max(...flux) / Math.hypot(...each(i => sphere.position[i]! - mid[i]!)) ** 2 };
  }).sort((a, b) => b.strength - a.strength || (a.sphere.id < b.sphere.id ? -1 : 1));
  const suns = stars.map(s => s.sphere);
  return { stars, suns, days: lit.map(sphere => ({ sphere, day: dayOf(scene, sphere, suns) })) };
}

/** `means`: for spheres with ground, the share of light the whole of it sends back in each channel, and its row among the grounds (land/store.ts). */
export function bodyFrame(scene: BodyScene, camera: CameraState, frames: FlightFrames, bands: Bands, means: ReadonlyMap<string, { mean: V3; row: number }> = new Map()): BodyFrame {
  // In the camera's own frame near a sphere: the system's metres are too coarse there (0.03 mm at 2 AU).
  const at = cameraPlace(camera, frames), home = sameFrame(commonFrame(at.frame, scene.frame), scene.frame) ? at.frame : scene.frame;
  const eye = convert(at, home).offset, turned = viewAxes(camera, frames, home), axes = viewAxes(camera, frames, scene.frame);
  const along = (a: V3[], v: V3): V3 => each(k => a[k]![0] * v[0] + a[k]![1] * v[1] + a[k]![2] * v[2]), view = (v: V3) => along(axes, v);
  const fromEye = (p: V3): V3 => { const q = convert({ frame: scene.frame, cell: [0, 0, 0], offset: p }, home).offset; return along(turned, each(i => q[i]! - eye[i]!)); };
  // Spheres that do not meet hide one another in the order of the tangents from the eye to them.
  const seen = scene.spheres.map(sphere => {
    const rel = fromEye(sphere.position), dist = Math.hypot(...rel), h = dist - sphere.radiusM;
    return { sphere, rel, dist, power: h * (dist + sphere.radiusM) };
  }).sort((a, b) => a.power - b.power || (a.sphere.id < b.sphere.id ? -1 : 1));
  const order = seen.map(s => s.sphere), n = order.length;
  if (n > 32) throw new RangeError('A star system holds at most 32 spheres');
  const plain = (s: Sphere) => each(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * (s.star ? leaves : radiance)(s.temperatureK, um, bands.z), 0));
  // A hole's ball stands for its disc: the light that one sends this way, over the ball's face.
  const light = (s: Sphere): V3 => {
    if (!s.hole) return plain(s);
    const at = seen.find(x => x.sphere === s)!, up = view(s.hole.axes.slice(6, 9) as V3), sine = -(up[0] * at.rel[0] + up[1] * at.rel[1] + up[2] * at.rel[2]) / at.dist, wide = (s.hole.disc.outerRg * gravityM(s.hole.disc.massSun) / s.radiusM) ** 2;
    return farAt(s.hole.disc, bands, sine).map(x => x * wide) as V3;
  };
  const limb = (s: Sphere) => s.hole ? [0, 0, 0] as V3 : each(c => bands.channels[c]!.reduce((a, [um, w]) =>
    a + w * (s.star ? leaves : radiance)(s.temperatureK, um, bands.z) * limbDarkening(s.temperatureK, um, bands.z), 0) / Math.max(light(s)[c]!, 1e-30));

  const balls = new Float32Array(n * BALL_FLOATS), id = new Uint32Array(balls.buffer);
  seen.forEach(({ sphere, rel, dist, power }, i) => {
    const o = i * BALL_FLOATS, sin = Math.min(sphere.radiusM / dist, 1), star = sphere.albedo === undefined;
    const ahead = rel[2] < -0.05 * dist, u = limb(sphere), own = light(sphere), mean = means.get(sphere.id);
    balls.set([rel[0] / dist, rel[1] / dist, rel[2] / dist, dist / 1e3, sin, Math.sqrt(Math.max(power, 0)) / dist,
      sphere.radiusM / 1e3, power / 1e6, ahead ? -rel[0] / rel[2] : 0, ahead ? -rel[1] / rel[2] : 0, Number(ahead)], o);
    id[o + 11] = i;
    if (star) balls.set(each(c => own[c]! / (1 - u[c]! / 3)), o + 12);
    balls[o + 15] = Number(star);
    balls.set(star ? u : mean?.mean ?? (sphere.reflects ? sentIn(sphere.reflects, bands) : [sphere.albedo!, sphere.albedo!, sphere.albedo!]), o + 16);
    balls[o + 19] = mean ? mean.row + 1 : 0;
  });

  const { stars: ranked, days } = lighting(scene, bands), stars = ranked.map(s => ({ ...s, row: order.indexOf(s.sphere) }));
  const sources = new Float32Array(Math.max(stars.length, 1) * SOURCE_FLOATS), words = new Uint32Array(sources.buffer);
  stars.forEach((s, i) => {
    sources.set([...s.flux, 0, ...limb(s.sphere)], i * SOURCE_FLOATS);
    words[i * SOURCE_FLOATS + 3] = s.row;
    words[i * SOURCE_FLOATS + 7] = i < scene.detailed ? STRIPS : COARSE_STRIPS;
  });
  const pairs = new Float32Array(n * n * 4), cover = new Uint32Array(Math.max(n * stars.length, 1));
  order.forEach((body, i) => {
    order.forEach((other, j) =>
      pairs.set([...view(each(k => (other.position[k]! - body.position[k]!) / 1e3)), other.radiusM / 1e3], (i * n + j) * 4));
    stars.forEach((s, k) => order.forEach((c, j) => {
      if (c !== body && c !== s.sphere && between(body, s.sphere, c)) cover[i * stars.length + k]! |= 1 << j;
    }));
  });
  days.forEach(({ sphere, day }, k) => balls.set([...view(day.pole), k, ...view(day.noon), 0, ...view(day.side), 0], order.indexOf(sphere) * BALL_FLOATS + 20));
  const centre = each(i => order.reduce((a, s) => a + s.position[i]! / n, 0));
  return { width: camera.width, height: camera.height, focal: cameraFocalPx(camera), view: v => view(v as V3), order, eyeKm: seen.map(s => each(i => s.rel[i]! / 1e3)), balls, sources, pairs, cover, days, sourceRow: stars.map(s => s.row),
    distanceM: Math.hypot(...fromEye(centre)),
    extentM: Math.max(...order.map(s => Math.hypot(...each(i => s.position[i]! - centre[i]!)) + s.radiusM)) };
}

/** light_at of the shader on the same numbers: source `k` at the point of sphere `row` with this outward normal (view axes). */
export function lightAtPoint(f: BodyFrame, row: number, normal: V3, k: number): Lit {
  const n = f.order.length, P = (j: number): CoverSeen => {
    const o = (row * n + j) * 4;
    return { at: each(i => f.pairs[o + i]!), radiusKm: f.pairs[o + 3]! };
  };
  const o = k * SOURCE_FLOATS, mask = f.cover[row * f.sourceRow.length + k]!;
  const src: SourceSeen = { ...P(f.sourceRow[k]!), flux: each(i => f.sources[o + i]!), limb: each(i => f.sources[o + 4 + i]!),
    strips: new Uint32Array(f.sources.buffer)[o + 7]! };
  return lightAt(normal, P(row).radiusKm, src, f.order.flatMap((_, j) => mask >>> j & 1 ? [P(j)] : []));
}

/** The star field starts beyond the system the camera is in, so its star is not drawn twice. Pc, from the usual limit. */
export function starsFrom(f: BodyFrame, usualM: number): number {
  return f.distanceM < usualM ? Math.min(usualM, 2 * (f.distanceM + f.extentM)) : usualM;
}
