/** What a hot world has thrown up over itself (plumes, a disc of debris), as an optional part of the trace: body/thrown.wgsl explains it. The vents are those of its maker (land-makers/planet-lava/globe.ts). */
import { Table } from '../../engine/table';
import { NOISE_ORDER } from '../../land-makers/planet-lava/fast.ts';
import { vents } from '../../land-makers/planet-lava/globe.ts';
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { PC_PER_KM, convert } from '../../core/frames';
import thrownWgsl from '../../shaders/photometric/body/thrown.wgsl?raw';
import { viewAxes, type Bands, type BodyFrame } from './frame';
import { onOld } from './land/made';
import type { V3 } from './light';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene, Sphere } from './scene';

/** Struct Thrown of body/thrown.wgsl. */
export const ThrownRows = new Table('THROWN', { head: ['ball:u32', 'count:u32', 'disc:u32', 'radius'], axes: 3, eye: ['x', 'y', 'z', 'w'], plumes: 12, order: 64 } as const);
/** Io's, as scene-globe's views had them: Pele, Tvashtar and Prometheus. Height m, density, colour, shade. */
const PLUMES = (): { d: number[]; H: number; k: number; col: V3; shade: V3 }[] => { const { pats } = vents(11); return [
  { d: pats[0]!.d, H: 300e3, k: 0.55, col: [0.85, 0.92, 1.1], shade: [0.8, 1, 1.5] }, { d: pats[3]!.d, H: 330e3, k: 0.42, col: [0.8, 0.92, 1.2], shade: [0.8, 1, 1.4] }, { d: pats[2]!.d, H: 85e3, k: 0.7, col: [0.9, 0.95, 1.05], shade: [1, 1, 1.1] }]; };
export const thrownPart: TracePart = { id: 'thrown', module: thrownWgsl, at: { ball: `if (i == thrown.ball && (thrown.count > 0u || thrown.disc != 0u)) { let h = thrown_over(b, d, id.xy, pixel); light += through * h.light; through *= h.through; }` } };
const thrower = (s: Sphere) => s.thrown !== undefined;

export class ThrownLayer implements PartLayer {
  readonly part = thrownPart;
  private readonly data: GPUBuffer; private readonly out = new Float32Array(4 * ThrownRows.rows);
  constructor(private readonly device: GPUDevice) { this.data = device.createBuffer({ label: 'thrown', size: 16 * ThrownRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
  static wanted(scene: BodyScene) { return scene.spheres.some(thrower); }
  wanted(scene: BodyScene) { return ThrownLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 26, resource: { buffer: this.data } }]; }
  write(f: BodyFrame, _bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames }): void {
    const row = f.order.findIndex(thrower), s = f.order[row];
    if (!s) return;
    const ground = from.frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = ground.unitPc / PC_PER_KM / (s.radiusM / 1e3);
    const eye = onOld(convert(cameraPlace(from.camera, from.frames), ground).offset.map(x => x * k) as V3), plumes = s.thrown === 'plumes' ? PLUMES() : [];
    ThrownRows.write({ head: { ball: row, count: plumes.length, disc: s.thrown === 'disc' ? 1 : 0, radius: s.radiusM / 1e3 }, axes: viewAxes(from.camera, from.frames, ground).flatMap(a => [...onOld(a), 0]), eye: { x: eye[0], y: eye[1], z: eye[2], w: 0 },
      plumes: Float32Array.from({ length: 48 }, (_, i) => { const p = plumes[Math.floor(i / 12)]; return p ? [...p.d, p.H / s.radiusM, p.k, ...p.col, ...p.shade, 0][i % 12]! : 0; }), order: new Float32Array(Uint32Array.from(NOISE_ORDER).buffer) }, this.out);
    this.device.queue.writeBuffer(this.data, 0, this.out);
  }
  destroy(): void { this.data.destroy(); }
}
