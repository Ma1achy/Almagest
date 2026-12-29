/** What a hot world has thrown up over itself (plumes, a disc of debris), as an optional part of the trace: body/thrown.wgsl explains it. The vents are those of its maker (land-makers/planet-lava/globe.ts). */
import { Table } from '../../engine/table';
import { NOISE_ORDER } from '../../land-makers/planet-lava/fast.ts';
import { vents } from '../../land-makers/planet-lava/globe.ts';
import { ANGLES, BEARINGS, type Fell, HEIGHTS, SHARE, THICK, hanging, warmth } from './fall';
import { lieOf } from './land/placed';
import { direction } from './land/cube';
import { radiance } from './planck';
import dust from './coma-dust.json';
import { comaMaps, patches, sunlit, type Giving, type TwoMaps } from './coma';
import { inBand } from './frame';
import { unevenOf } from './land/relief';
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { PC_PER_KM, convert } from '../../core/frames';
import thrownWgsl from '../../shaders/photometric/body/thrown.wgsl?raw';
import { viewAxes, type Bands, type BodyFrame } from './frame';
import { onOld } from './land/made';
import type { V3 } from './light';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene, Sphere } from './scene';
import { LAYER_TEXELS, type TableRoom } from './tables';

/** Its rows in body/thrown.wgsl: ball, how many plumes, whether it has a disc, km; the picture's axes and the eye on the world's own, over its radius; the plumes; the noise's shuffled numbers. */
export const ThrownRows = new Table('THROWN', { head: ['ball', 'count', 'disc', 'radius'], axes: 3, eye: ['x', 'y', 'z', 'w'], plumes: 12, order: 64 } as const);
/** Io's, as scene-globe's views had them: Pele, Tvashtar and Prometheus. Height m, density, colour, shade. */
const PLUMES = (): { d: number[]; H: number; k: number; col: V3; shade: V3 }[] => { const { pats } = vents(11); return [
  { d: pats[0]!.d, H: 300e3, k: 0.55, col: [0.85, 0.92, 1.1], shade: [0.8, 1, 1.5] }, { d: pats[3]!.d, H: 330e3, k: 0.42, col: [0.8, 0.92, 1.2], shade: [0.8, 1, 1.4] }, { d: pats[2]!.d, H: 85e3, k: 0.7, col: [0.9, 0.95, 1.05], shade: [1, 1, 1.1] }]; };
/** Its rows, last; before them what hangs over a world after a fall (fall.ts): cells, then by angle what came down, then by bearing the rays. */
const CELLS = HEIGHTS * ANGLES, GRID = Math.ceil((CELLS + ANGLES + BEARINGS) / LAYER_TEXELS), LAYERS = GRID + 1;
export const thrownPart: TracePart = { id: 'thrown', module: `${ThrownRows.wgsl()}\nconst THROWN_LAYERS = ${LAYERS}u;\n${thrownWgsl}`, tables: LAYERS, last: true, at: {
  ball: `if (f32(i) == thrown_row(THROWN_HEAD).x) { let h = thrown_over(b, d, id.xy, pixel); light += through * h.light; through *= h.through; }`,
  // Seen from the ground under it, a plume stands behind the land and its air.
  end: `if (thrown_row(THROWN_HEAD).z > 2.5 && any(through > vec3f(0.0))) { let h = fell_sky(d, id.xy); light += through * h.light; through *= h.through; }
if (thrown_row(THROWN_HEAD).z < 0.0) { let free = clamp(dot(through, vec3f(1.0 / 3.0)), 0.0, 1.0); let h = coma_seen(d, dist, id.xy); light = light * h.near.through + (1.0 - free) * h.near.light + free * h.all.light; through *= h.all.through; }` } };
/** Dust round a comet: its depth straight up from the ground, at .55 um; and how far out it ends, in radii, where it does. With `giving` that depth is over open ice square to the star,
 * and coma.ts says where such ice lies and what the star does to it; without, the dust leaves evenly. */
export interface Coma { dust: number; reach?: number; giving?: Giving }
/** Of the dust of a comet, whose rows stand where those of plumes and of the noise do: what it scatters in each band and its depth, what a ray loses to it, whether its nucleus has a shape of its own, and its phase function. */
export function comaRows({ dust: depth, reach = 0, giving }: Coma, bands: Bands, shaped: boolean): { plumes: Float32Array; order: Float32Array } {
  const U = dust.um, at = (row: readonly number[]) => (um: number) => { const i = Math.max(0, Math.min(U.length - 2, U.filter(x => x <= um).length - 1)), t = Math.min(1, Math.max(0, (um - U[i]!) / (U[i + 1]! - U[i]!))); return row[i]! + t * (row[i + 1]! - row[i]!); }, three = (row: readonly number[]) => [0, 1, 2].map(c => inBand(bands, c, at(row))), plumes = new Float32Array(48);
  plumes.set([...three(dust.scattered), depth, ...three(dust.scattered.map((s, i) => s * (1 - dust.ahead[i]!) + dust.taken[i]!)), reach, Number(shaped), giving?.turn ?? 0, Number(!!giving)]);
  return { plumes, order: Float32Array.from({ length: 256 }, (_, i) => i % 4 === 3 ? 0 : inBand(bands, i % 4, at(dust.phase.map(p => p[i >> 2]!)))) };
}
const thrower = (s: Sphere) => s.thrown !== undefined;
/** Light of a star at a ball, by the fourth power of its warmth. */
const lights = (star: Sphere, s: Sphere) => star.radiusM ** 2 * star.temperatureK ** 4 / Math.max(1, star.position.reduce((a, x, i) => a + (x - s.position[i]!) ** 2, 0));

export class ThrownLayer implements PartLayer {
  readonly part = thrownPart;
  private readonly out = new Float32Array(4 * LAYER_TEXELS);
  static wanted(scene: BodyScene) { return scene.spheres.some(thrower); }
  wanted(scene: BodyScene) { return ThrownLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames }, _air?: unknown, room?: TableRoom): void {
    const row = f.order.findIndex(thrower), s = f.order[row];
    if (!room) throw new Error('What is thrown up needs its place among the tables');
    if (!s) { room.put(GRID, this.out.fill(-1)); return; }
    const ground = from.frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = ground.unitPc / PC_PER_KM / (s.radiusM / 1e3);
    const world = convert(cameraPlace(from.camera, from.frames), ground).offset.map(x => x * k) as V3, rows = { ball: row, radius: s.radiusM / 1e3 }, order = Float32Array.from(NOISE_ORDER), own = viewAxes(from.camera, from.frames, ground);
    if (typeof s.thrown === 'object' && 'dust' in s.thrown) { const star = scene.spheres.filter(x => x.albedo === undefined).sort((a, b) => lights(b, s) - lights(a, s))[0], p = star && convert({ frame: scene.frame, cell: [0, 0, 0], offset: star.position }, ground).offset, l = p && Math.hypot(...p);
      this.coma(s, s.thrown, bands, room, { ...rows, own, eye: world, sun: p && l ? p.map(x => x / l) as V3 : [1, 0, 0] }); return; }
    if (typeof s.thrown === 'object') { this.fell(s, s.thrown, bands, room, { ...rows, order, own, eye: world }); return; }
    const eye = onOld(world), plumes = s.thrown === 'plumes' ? PLUMES() : [];
    ThrownRows.write({ head: { ...rows, count: plumes.length, disc: s.thrown === 'disc' ? 1 : 0 }, axes: own.flatMap(a => [...onOld(a), 0]), eye: { x: eye[0], y: eye[1], z: eye[2], w: 0 },
      plumes: Float32Array.from({ length: 48 }, (_, i) => { const p = plumes[Math.floor(i / 12)]; return p ? [...p.d, p.H / s.radiusM, p.k, ...p.col, ...p.shade, 0][i % 12]! : 0; }), order }, this.out);
    room.put(GRID, this.out);
  }
  /** Dust round a comet's nucleus. */
  private coma(s: Sphere, depth: Coma, bands: Bands, room: TableRoom, o: { ball: number; radius: number; own: readonly V3[]; eye: V3; sun: V3 }): void {
    if (depth.giving) this.maps(depth.giving, o.sun, room);
    ThrownRows.write({ head: { ball: o.ball, count: 0, disc: -1, radius: o.radius }, axes: o.own.flatMap(a => [...a, 0]), eye: { x: o.eye[0], y: o.eye[1], z: o.eye[2], w: 0 }, ...comaRows(depth, bands, !!s.land && unevenOf(s.land, s.radiusM)) }, this.out);
    room.put(GRID, this.out);
  }
  private readonly grid = new Float32Array(4 * LAYER_TEXELS * GRID);
  private given: { of: Giving; ice: TwoMaps; sun: V3 } | null = null;
  /** Its maps, again when the star stands two degrees elsewhere over the ground. */
  private maps(g: Giving, sun: V3, room: TableRoom): void {
    const was = this.given, same = was?.of === g, near = same && was.sun[0] * sun[0] + was.sun[1] * sun[1] + was.sun[2] * sun[2] > .9994;
    if (!near) { this.given = { of: g, ice: was && was.of.seed === g.seed && was.of.share === g.share ? was.ice : patches(g), sun }; comaMaps(this.given.ice, sunlit(g, sun), this.grid); }
    if (!near || room.fresh) { this.hung = ''; room.put(0, this.grid); }
  }
  private hung = '';
  /** After a stone fell. Its rows stand where those of plumes do: way to the place, thickness; two ways across it, seconds since, what came down at most; light of the hot middle and of the rays. */
  private fell(s: Sphere, f: Fell, bands: Bands, room: TableRoom, o: { ball: number; radius: number; order: Float32Array; own: readonly V3[]; eye: V3 }): void {
    const t = f.seconds, key = `${t}`, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
    if (room.fresh || this.hung !== key) {
      const h = hanging(t), grid = new Float32Array(4 * LAYER_TEXELS * GRID); this.hung = key; this.given = null;
      for (let i = 0; i < CELLS; i++) { grid[4 * i] = SHARE[0] * h.cells[2 * i]!; grid[4 * i + 1] = SHARE[1] * h.cells[2 * i + 1]!; }
      for (let j = 0; j < ANGLES; j++) { grid[4 * (CELLS + j)] = SHARE[0] * h.down[2 * j]!; grid[4 * (CELLS + j) + 1] = SHARE[1] * h.down[2 * j + 1]!; }
      for (let i = 0; i < BEARINGS; i++) grid[4 * (CELLS + ANGLES + i)] = h.round[i]!;
      room.put(0, grid); this.most = Math.max(1e-9, ...Array.from({ length: ANGLES }, (_, j) => grid[4 * (CELLS + j)]! + 2 * grid[4 * (CELLS + j) + 1]!));
    }
    let at: V3;
    if ('farM' in f.at) {
      const place = s.land?.place; if (!place) throw new Error('A fall seen from a place needs that place'); const { mid, x, y } = lieOf(place, direction), a = f.at.azimuthDeg * Math.PI / 180, th = f.at.farM / s.radiusM;
      at = [0, 1, 2].map(k => Math.cos(th) * mid[k]! + Math.sin(th) * (Math.cos(a) * x[k]! + Math.sin(a) * y[k]!)) as unknown as V3;
    } else at = unit(f.at);
    // From the ground the look is the one of `ground`, from anywhere above a tenth of a radius that of `orbit`.
    const e1 = unit(cross(Math.abs(at[2]) > 0.999 ? [1, 0, 0] : [0, 0, 1], at)), n1 = cross(at, e1), low = Math.hypot(...o.eye) < 1.1, light = warmth(t).map(T => [0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(low ? T : Math.max(600, T), um, bands.z), 0)));
    ThrownRows.write({ head: { ball: o.ball, count: 0, disc: low ? 3 : 2, radius: o.radius }, axes: o.own.flatMap(a => [...a, 0]), eye: { x: o.eye[0], y: o.eye[1], z: o.eye[2], w: 0 },
      plumes: Float32Array.from([...at, low ? THICK.ground : THICK.orbit, ...e1, t, ...n1, this.most, ...light[0]!, 0, ...light[1]!, 0, ...new Array<number>(28).fill(0)]), order: o.order }, this.out);
    room.put(GRID, this.out);
  }
  private most = 1;
  destroy(): void {}
}
