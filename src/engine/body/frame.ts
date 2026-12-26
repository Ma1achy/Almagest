/** What the body pass needs for one picture, from the system and the camera in double precision. Layouts: engine/body/shaders/light.wgsl. */
import { Table } from '../table';
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, type CameraState, type FlightFrames } from '../../core/camera';
import { commonFrame, convert, convertVector, sameFrame, type Frame } from '../../core/frames';
import { dayOf, type Day } from './warm';
import { radiance } from '../../core/planck';
import { AU_M, limbDarkening, sentAt, type BodyScene, type Sphere } from './scene';
import { farAt } from '../../kinds/black-hole/far';
import { gravityM, reachRg } from '../../kinds/black-hole/index';
import { leaves } from '../../kinds/star/star';
import { gasScaleM } from '../../core/gas-scale';
import { SOFT, softReach, softRows } from './wander';
import { COARSE_STRIPS, STRIPS, lightAt, type CoverSeen, type Lit, type SourceSeen, type V3 } from '../../core/sunlight';

/** Struct Ball of engine/body/shaders/light.wgsl. */
export const BallRows = new Table('BALL', {
  dir: ['x', 'y', 'z', 'dist'], disc: ['sin', 'cos', 'radius', 'power'], plane: ['x', 'y', 'ahead', 'id:u32'], glow: ['r', 'g', 'b', 'star'], albedo: ['r', 'g', 'b', 'land'],
  pole: ['x', 'y', 'z', 'warm'], noon: ['x', 'y', 'z'], side: ['x', 'y', 'z'],
} as const);
/** Struct Source. */
export const SourceRows = new Table('SOURCE', { flux: ['r', 'g', 'b', 'ball:u32'], limb: ['r', 'g', 'b', 'strips:u32'] } as const);
export const BALL_FLOATS = 4 * BallRows.rows, SOURCE_FLOATS = 4 * SourceRows.rows, PAIR_FLOATS = 4;
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
const each = (f: (i: number) => number): V3 => [f(0), f(1), f(2)];

/** Per channel, the observed wavelengths (um) it adds up and their weights (spectra.ts channelBands). */
export interface Bands {
  channels: [um: number, weight: number][][]; z: number;
  /** Width of each channel's filter in ln(wavelength) where the observer has set one (spectra.ts channelWidths); null or absent: a broad one. */
  widths?: readonly (number | null)[];
}
/** Whether channel c is a filter no wider than `most` (ln wavelength) with this line of the source (um, at rest) in it. */
export const onLine = (b: Bands, c: number, um: number, most: number) => {
  const width = b.widths?.[c];
  return width != null && width <= most && b.channels[c]!.some(([at]) => Math.abs(Math.log(at / (um * (1 + b.z)))) <= width / 2);
};
export interface BodyFrame {
  /** Spheres from the nearest outward, as drawn; `pairs` and `cover` count by this order. */
  order: Sphere[];
  eyeKm: V3[];
  balls: Float32Array; sources: Float32Array; pairs: Float32Array; cover: Uint32Array;
  /** What lights the rest: the suns, and by night a moon (`moonOver`), which leads them once their dusk is weak. */ sourceRow: number[];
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

/** Eye to a point of the system, km on the picture's axes, as bodyFrame works it out. */
export function fromEye(scene: BodyScene, camera: CameraState, frames: FlightFrames): (p: V3) => V3 {
  const at = cameraPlace(camera, frames), home = sameFrame(commonFrame(at.frame, scene.frame), scene.frame) ? at.frame : scene.frame, eye = convert(at, home).offset, axes = viewAxes(camera, frames, home);
  return p => { const q = convert({ frame: scene.frame, cell: [0, 0, 0], offset: p }, home).offset, v = each(i => (q[i]! - eye[i]!) / 1e3); return each(k => axes[k]![0] * v[0] + axes[k]![1] * v[1] + axes[k]![2] * v[2]); };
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

/** By night near the ground the brightest moon in the sky lights it. `from`: sine of a sun's height under which a moon counts, where its light is a thousandth of the dusk's; `leads`: where the dusk is weaker than a full moon, and shadows and clouds go by the moon. `high`: up to this part of the radius. */
export const MOONLIT = { from: -0.02, leads: -0.15, high: 0.05 } as const;
/** What a dull ball (Lambert) sends to a far eye, by the cosine of the angle at the ball between sun and eye: times its albedo, the light on it and (radius / distance)^2. */
export const ballPhase = (cos: number): number => { const c = Math.min(1, Math.max(-1, cos)), a = Math.acos(c); return 2 / (3 * Math.PI) * (Math.sin(a) + (Math.PI - a) * c); };
type Lamp = { sphere: Sphere; flux: V3 };
/** The moon that lights the ground under the eye; `flux` as a star has it: what falls on a face 1 AU away. */
function moonOver(order: readonly Sphere[], eyeKm: readonly V3[], stars: readonly Lamp[], albedo: (s: Sphere) => V3): Lamp & { leads: boolean } | null {
  const ground = order[0], at = eyeKm[0]!, far = Math.hypot(...at);
  if (!ground || ground.albedo === undefined || !stars.length || far * 1e3 > ground.radiusM * (1 + MOONLIT.high)) return null;
  const sine = (p: V3) => -(p[0] * at[0] + p[1] * at[1] + p[2] * at[2]) / (Math.hypot(...p) * far), day = Math.max(...stars.map(s => sine(eyeKm[order.indexOf(s.sphere)]!)));
  if (day > MOONLIT.from) return null;
  let best: Lamp & { leads: boolean } | null = null, most = 0;
  for (const [i, moon] of order.entries()) {
    if (moon === ground || moon.albedo === undefined || sine(eyeKm[i]!) < -0.02) continue;
    const back = each(k => ground.position[k]! - moon.position[k]!), d = Math.hypot(...back), sent = albedo(moon), flux: V3 = [0, 0, 0];
    for (const s of stars) {
      const to = each(k => s.sphere.position[k]! - moon.position[k]!), l = Math.hypot(...to), k = ballPhase((to[0] * back[0] + to[1] * back[1] + to[2] * back[2]) / (l * d)) * (moon.radiusM / l) ** 2;
      for (let c = 0; c < 3; c++) flux[c]! += s.flux[c]! * sent[c]! * k;
    }
    const here = Math.max(...flux) / d ** 2;
    if (here > most) { most = here; best = { sphere: moon, flux, leads: day < MOONLIT.leads }; }
  }
  return best;
}

/** Words of a source's rows behind `cover`, and the number they begin with (engine/body/shaders/light.wgsl SOFT_WORDS, SOFT_MARK). */
const SOFT_WORDS = 4 + 6 * SOFT, SOFT_MARK = 1397704192;
const softMade: { key: string; rows: Float32Array }[] = [];
/** For the ball with air that is nearest: how dark its sky is where a moon stands before a star (wander.ts), a set of rows for each star; null while none does. */
function skyShade(order: readonly Sphere[], stars: readonly { row: number; limb: V3 }[], pairs: Float32Array, cover: Uint32Array): Uint32Array | null {
  const n = order.length, i = order.findIndex(s => s.air && s.gravity); if (i < 0) return null;
  const at = (j: number): V3 => each(k => pairs[4 * (i * n + j) + k]!), R = pairs[4 * (i * n + i) + 3]!; let out: Uint32Array | null = null;
  stars.forEach(({ row, limb }, k) => {
    const mask = cover[i * stars.length + k]!; if (!mask) return;
    // Of several the one that hides most: all but one are nearly always far smaller.
    const S = at(row), cs = order.flatMap((_, j) => mask >>> j & 1 ? [j] : []).sort((a, b) => pairs[4 * (i * n + b) + 3]! / Math.hypot(...at(b)) - pairs[4 * (i * n + a) + 3]! / Math.hypot(...at(a))), j = cs[0]!, C = at(j), to = each(q => S[q]! - C[q]!), l = Math.hypot(...to); if (!(l > 0)) return;   // two suns in one place: neither throws a shadow
    const dir = each(q => to[q]! / l);
    // Where the middle line of the shadow meets the ground, or passes nearest to it.
    const b = C[0] * dir[0] + C[1] * dir[1] + C[2] * dir[2], near2 = Math.hypot(...C) ** 2 - b * b, t = b - Math.sqrt(Math.max(R * R - near2, 0)), foot = each(q => C[q]! - dir[q]! * t), h = Math.hypot(...foot), up = Math.asin(Math.min(1, Math.max(-1, (foot[0] * dir[0] + foot[1] * dir[1] + foot[2] * dir[2]) / h))) * 180 / Math.PI; if (t <= 0) return;
    const e = { star: Math.asin(Math.min(1, pairs[4 * (i * n + row) + 3]! / (l + t))), cover: Math.asin(Math.min(1, pairs[4 * (i * n + j) + 3]! / t)), farM: 1e3 * t, limb }, H = gasScaleM(order[i]!.air!, order[i]!.gravity!);
    // Steps too small to see: the moon's way over minutes does not make them anew at each picture.
    const grain = (x: number, s: number) => Math.round(Math.log(x) / s), key = [grain(e.star, 2e-3), grain(e.cover, 2e-3), grain(e.farM, 2e-3), Math.round(Math.max(up, 0) / 2), Math.round(H / 50), ...limb.map(x => Math.round(50 * x))].join();
    let made = softMade.find(m => m.key === key); if (!made) { made = { key, rows: softRows(e, Math.max(up, 0), H) }; softMade.unshift(made); softMade.length = Math.min(softMade.length, 8); }
    out ??= new Uint32Array(stars.length * SOFT_WORDS); const o = k * SOFT_WORDS, f = new Float32Array(out.buffer); out[o] = SOFT_MARK + i; out[o + 1] = j; f[o + 2] = softReach(e) / 1e3; f.set(made.rows, o + 4);
  });
  return out;
}
/** `means`: for spheres with ground, the share of light the whole of it sends back in each channel, and its row among the grounds (kinds/planet/land/store.ts). */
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

  const balls = new Float32Array(n * BALL_FLOATS);
  seen.forEach(({ sphere, rel, dist, power }, i) => {
    const sin = Math.min(sphere.radiusM / dist, 1), star = sphere.albedo === undefined;
    const ahead = rel[2] < -0.05 * dist, u = limb(sphere), own = light(sphere), mean = means.get(sphere.id);
    BallRows.writeSome({
      dir: { x: rel[0] / dist, y: rel[1] / dist, z: rel[2] / dist, dist: dist / 1e3 }, disc: { sin, cos: Math.sqrt(Math.max(power, 0)) / dist, radius: sphere.radiusM / 1e3, power: power / 1e6 },
      plane: { x: ahead ? -rel[0] / rel[2] : 0, y: ahead ? -rel[1] / rel[2] : 0, ahead: Number(ahead), id: i },
      glow: { ...rgb(star ? each(c => own[c]! / (1 - u[c]! / 3)) : [0, 0, 0]), star: Number(star) },
      albedo: { ...rgb(star ? u : mean?.mean ?? (sphere.reflects ? sentIn(sphere.reflects, bands) : [sphere.albedo!, sphere.albedo!, sphere.albedo!])), land: mean ? mean.row + 1 : 0 },
    }, balls, i * BallRows.rows);
  });

  const { stars: ranked, days } = lighting(scene, bands), back = (s: Sphere): V3 => means.get(s.id)?.mean ?? (s.reflects ? sentIn(s.reflects, bands) : [s.albedo!, s.albedo!, s.albedo!]);
  const moon = moonOver(order, seen.map(s => each(i => s.rel[i]! / 1e3)), ranked, back);
  const stars = (moon ? moon.leads ? [moon, ...ranked] : [...ranked, moon] : ranked).map(s => ({ sphere: s.sphere, flux: s.flux, row: order.indexOf(s.sphere) }));
  const sources = new Float32Array(Math.max(stars.length, 1) * SOURCE_FLOATS);
  stars.forEach((s, i) => {
    SourceRows.writeSome({ flux: { ...rgb(s.flux), ball: s.row }, limb: { ...rgb(s.sphere.albedo === undefined ? limb(s.sphere) : [0, 0, 0]), strips: i < scene.detailed ? STRIPS : COARSE_STRIPS } }, sources, i * SourceRows.rows);
  });
  const pairs = new Float32Array(n * n * 4), cover = new Uint32Array(Math.max(n * stars.length, 1));
  order.forEach((body, i) => {
    order.forEach((other, j) =>
      pairs.set([...view(each(k => (other.position[k]! - body.position[k]!) / 1e3)), other.radiusM / 1e3], (i * n + j) * 4));
    stars.forEach((s, k) => order.forEach((c, j) => {
      if (c !== body && c !== s.sphere && between(body, s.sphere, c)) cover[i * stars.length + k]! |= 1 << j;
    }));
  });
  const shade = skyShade(order, stars.map(s => ({ row: s.row, limb: limb(s.sphere) })), pairs, cover), covers = shade ? new Uint32Array(cover.length + shade.length) : cover;
  if (shade) { covers.set(cover); covers.set(shade, cover.length); }
  days.forEach(({ sphere, day }, k) => BallRows.writeSome({ pole: { ...xyz(view(day.pole)), warm: k }, noon: xyz(view(day.noon)), side: xyz(view(day.side)) }, balls, order.indexOf(sphere) * BallRows.rows));
  const centre = each(i => order.reduce((a, s) => a + s.position[i]! / n, 0));
  return { width: camera.width, height: camera.height, focal: cameraFocalPx(camera), view: v => view(v as V3), order, eyeKm: seen.map(s => each(i => s.rel[i]! / 1e3)), balls, sources, pairs, cover: covers, days, sourceRow: stars.map(s => s.row),
    distanceM: Math.hypot(...fromEye(centre)),
    extentM: Math.max(...order.map(s => Math.hypot(...each(i => s.position[i]! - centre[i]!)) + s.radiusM)) };
}

export function firstSun(f: BodyFrame): number {
  const i = f.sourceRow.findIndex(row => f.order[row]!.albedo === undefined);
  return i < 0 ? f.sourceRow.length : i;
}

/** A disc narrower than this, pixels, is a point. */
export const LEAST_DISC_PX = 2;
/**
 * A hole gives and returns no light: without its disc its ball is black. What the disc lights stays lit. `drawn`: the row whose disc is in the picture (kinds/black-hole/layer.ts), -1
 * for none. `points`: from so far that a disc is a point, the ball goes on standing for it, with its light.
 */
export function withoutDiscs(f: BodyFrame, drawn: number, points: boolean): void {
  f.order.forEach((s, i) => {
    if (!s.hole || i === drawn || points && reachRg(s.hole.disc) * gravityM(s.hole.disc.massSun) / 1e3 / Math.hypot(...f.eyeKm[i]!) * f.focal < LEAST_DISC_PX) return;
    BallRows.writeSome({ glow: { ...rgb([0, 0, 0]), star: 1 } }, f.balls, i * BallRows.rows);
  });
}

/** Radius of sphere `row` in the picture, pixels, at most the picture's height; 0 where it is outside or under a pixel. A hole with all of its disc. */
export function pixelsOf(f: BodyFrame, row: number): number {
  const s = f.order[row]!, at = f.eyeKm[row]!, d = Math.hypot(...at), r = (s.hole ? s.hole.disc.outerRg * gravityM(s.hole.disc.massSun) : s.radiusM) / 1e3;
  if (r >= d) return f.height;
  const wide = Math.asin(r / d), off = Math.acos(Math.max(-1, Math.min(1, -at[2] / d)));
  return wide * f.focal > 1 && off < wide + Math.atan(Math.hypot(f.width, f.height) / 2 / f.focal) ? Math.min(wide * f.focal, f.height) : 0;
}

/** light_at of the shader on the same numbers: source `k` at the point of sphere `row` with this outward normal (view axes). */
export function lightAtPoint(f: BodyFrame, row: number, normal: V3, k: number, heightM = 0): Lit {
  const n = f.order.length, P = (j: number): CoverSeen => {
    const o = (row * n + j) * 4;
    return { at: each(i => f.pairs[o + i]!), radiusKm: f.pairs[o + 3]! };
  };
  const o = k * SOURCE_FLOATS, mask = f.cover[row * f.sourceRow.length + k]!;
  const src: SourceSeen = { ...P(f.sourceRow[k]!), flux: each(i => f.sources[o + SourceRows.float('flux') + i]!), limb: each(i => f.sources[o + SourceRows.float('limb') + i]!),
    strips: new Uint32Array(f.sources.buffer)[o + SourceRows.float('limb', 'strips')]! };
  return lightAt(normal, P(row).radiusKm + heightM / 1e3, src, f.order.flatMap((_, j) => mask >>> j & 1 ? [P(j)] : []));
}

/** The star field starts beyond the system the camera is in, so its star is not drawn twice. Pc, from the usual limit. */
export function starsFrom(f: BodyFrame, usualM: number): number {
  return f.distanceM < usualM ? Math.min(usualM, 2 * (f.distanceM + f.extentM)) : usualM;
}
