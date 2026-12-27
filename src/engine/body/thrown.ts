/** What a hot world has thrown up over itself (plumes, a disc of debris), as an optional part of the trace: engine/body/shaders/thrown.wgsl explains it. The vents are those of its maker (makers/land/planet-lava/globe.ts). */
import { Table } from '../table';
import { NOISE_ORDER } from '../../makers/land/planet-lava/fast.ts';
import { vents } from '../../makers/land/planet-lava/globe.ts';
import { ANGLES, BEARINGS, HEIGHTS, SHARE, THICK, hanging, type Fell, warmth } from '../../core/ejecta';
import { lieOf } from '../../kinds/planet/land/placed';
import { direction } from '../../core/cube';
import { radiance } from '../../core/planck';
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { PC_PER_KM, convert } from '../../core/frames';
import thrownWgsl from './shaders/thrown.wgsl?raw';
import { viewAxes } from './frame';
import type { Bands } from '../../core/bands';
import type { BodyFrame } from './body-frame';
import { onOld } from '../../kinds/planet/land/made';
import type { V3 } from '../../core/sunlight';
import type { PartLayer, TracePart } from './trace-part.gpu';
import type { BodyScene, Sphere } from './scene';
import { LAYER_TEXELS, type TableRoom } from './tables';

/** Its rows in engine/body/shaders/thrown.wgsl: ball, how many plumes, whether it has a disc, km; the picture's axes and the eye on the world's own, over its radius; the plumes; the noise's shuffled numbers. */
export const ThrownRows = new Table('THROWN', { head: ['ball', 'count', 'disc', 'radius'], axes: 3, eye: ['x', 'y', 'z', 'w'], plumes: 12, order: 64 } as const);
/** Io's, as scene-globe's views had them: Pele, Tvashtar and Prometheus. Height m, density, colour, shade. */
const PLUMES = (): { d: number[]; H: number; k: number; col: V3; shade: V3 }[] => { const { pats } = vents(11); return [
  { d: pats[0]!.d, H: 300e3, k: 0.55, col: [0.85, 0.92, 1.1], shade: [0.8, 1, 1.5] }, { d: pats[3]!.d, H: 330e3, k: 0.42, col: [0.8, 0.92, 1.2], shade: [0.8, 1, 1.4] }, { d: pats[2]!.d, H: 85e3, k: 0.7, col: [0.9, 0.95, 1.05], shade: [1, 1, 1.1] }]; };
/** Its rows, last; before them what hangs over a world after a fall (fall.ts): cells, then by angle what came down, then by bearing the rays. */
const CELLS = HEIGHTS * ANGLES, GRID = Math.ceil((CELLS + ANGLES + BEARINGS) / LAYER_TEXELS), LAYERS = GRID + 1;
export const thrownPart: TracePart = { id: 'thrown', module: `${ThrownRows.wgsl()}\nconst THROWN_LAYERS = ${LAYERS}u;\n${thrownWgsl}`, tables: LAYERS, last: true, at: {
  ball: `if (f32(i) == thrown_row(THROWN_HEAD).x) { let h = thrown_over(b, d, id.xy, pixel); light += through * h.light; through *= h.through; }`,
  // Seen from the ground under it, a plume stands behind the land and its air.
  end: `if (thrown_row(THROWN_HEAD).z > 2.5 && any(through > vec3f(0.0))) { let h = fell_sky(d, id.xy); light += through * h.light; through *= h.through; }` } };
const thrower = (s: Sphere) => s.thrown !== undefined;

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
    if (typeof s.thrown === 'object') { this.fell(s, s.thrown, bands, room, { ...rows, order, own, eye: world }); return; }
    const eye = onOld(world), plumes = s.thrown === 'plumes' ? PLUMES() : [];
    ThrownRows.write({ head: { ...rows, count: plumes.length, disc: s.thrown === 'disc' ? 1 : 0 }, axes: own.flatMap(a => [...onOld(a), 0]), eye: { x: eye[0], y: eye[1], z: eye[2], w: 0 },
      plumes: Float32Array.from({ length: 48 }, (_, i) => { const p = plumes[Math.floor(i / 12)]; return p ? [...p.d, p.H / s.radiusM, p.k, ...p.col, ...p.shade, 0][i % 12]! : 0; }), order }, this.out);
    room.put(GRID, this.out);
  }
  private hung = '';
  /** After a stone fell. Its rows stand where those of plumes do: way to the place, thickness; two ways across it, seconds since, what came down at most; light of the hot middle and of the rays. */
  private fell(s: Sphere, f: Fell, bands: Bands, room: TableRoom, o: { ball: number; radius: number; order: Float32Array; own: readonly V3[]; eye: V3 }): void {
    const t = f.seconds, key = `${t}`, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
    if (room.fresh || this.hung !== key) {
      const h = hanging(t), grid = new Float32Array(4 * LAYER_TEXELS * GRID); this.hung = key;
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
