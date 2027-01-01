import { BoundedMap } from '../../../core/memory/cache';
import { convert, PC_PER_KM } from '../../../core/physics/frames/coordinates';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { farStars, makeArc, type ArcMade } from '../../../makers/life/star-life/flight/arc';
import { PETROVA_FILTER, type LineFilter } from '../../../makers/life/star-life/growth/filter';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';
import { PHYSICS } from '../../../makers/life/star-life/constants';
import { cameraFocalPx, cameraPlace } from '../camera/flight/state';
import { viewAxes } from '../camera/flight/view-axes';
import type { FlatSpace } from '../debug-picture/scene';
import type { FlatFrame, Host } from '../frame/hosts';
import type { Lease } from '../gpu/context.gpu';
import { compiled, computePipeline } from '../gpu/pipelines.gpu';
import type { Channels } from '../picture/bands';
import type { LightScene } from '../picture/contract';
import { METER_WORDS } from '../picture/pack';
import type { GpuCameraChain, GpuCameraStep, GpuRadianceTarget, GpuScreenTarget } from '../picture/screen.gpu';
import { giveStarLifeLight } from './light';
import { openPetrovaPass, type PetrovaFrameInput, type PetrovaGpuFault, type PetrovaPass } from './petrova.gpu';
import {
  arcAskForRecord,
  petrovaViewAt,
  type PetrovaRecordFault,
  type PetrovaSystemRecord,
  type SystemCameraFrame,
} from './record';
import { petrovaShaders } from './shaders';
import type { StarLifeSpace, StarLifeSpaceEntry } from './world';
import { laterHost } from '../frame/later';

const METRES_PER_PC = 1000 / PC_PER_KM;
const MAX_CACHED_ARCS = 16;

interface CachedArc {
  readonly key: string;
  readonly made: ArcMade;
  readonly stars: Float32Array<ArrayBuffer>;
}

export async function openPetrovaGpuCameraChain(
  device: GPUDevice,
  lineFilter: LineFilter = PETROVA_FILTER,
): Promise<Answer<GpuCameraChain<GpuRadianceTarget, GpuRadianceTarget, GpuRadianceTarget>>> {
  const built = attempt(() => {
    const module = device.createShaderModule({ label: 'petrova camera chain', code: petrovaShaders().tone });
    const groupLayout = device.createBindGroupLayout({
      label: 'petrova camera chain layout',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const layout = device.createPipelineLayout({ label: 'petrova camera chain pipeline', bindGroupLayouts: [groupLayout] });
    return { module, groupLayout, layout };
  }, cause => ({ kind: 'outside-law', law: 'petrova-gpu', says: 'Could not open Petrova GPU camera chain. ' + String(cause) } as const));
  if (!built.ok) return built;
  const pipes = await compiled([
    computePipeline(device, 'petrova camera develop', {
      label: 'petrova camera develop',
      layout: built.value.layout,
      compute: { module: built.value.module, entryPoint: 'develop_petrova' },
    }),
  ]);
  if (!pipes.ok) return failed({ kind: 'outside-law', law: 'petrova-gpu', says: pipes.error.message });
  const pipe = pipes.value[0]!;
  const uniformBuf = device.createBuffer({ label: 'petrova camera uniform', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let screenBuf: GPUBuffer | undefined;
  let meterBuf: GPUBuffer | undefined;

  return succeeded({
    optics: scene => succeeded(scene),
    sensor: image => succeeded(image),
    film: signal => succeeded(signal),
    look(image: GpuRadianceTarget, step: GpuCameraStep): Answer<GpuScreenTarget> {
      const pixels = image.width * image.height;
      const screenBytes = Math.max(16, Math.ceil((4 * (1 + pixels)) / 16) * 16);
      const meterBytes = METER_WORDS * 4;
      return attempt(() => {
        if (!screenBuf || screenBuf.size < screenBytes) {
          screenBuf?.destroy();
          screenBuf = device.createBuffer({ label: 'petrova camera screen', size: screenBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        }
        if (!meterBuf || meterBuf.size < meterBytes) {
          meterBuf?.destroy();
          meterBuf = device.createBuffer({ label: 'petrova camera meter', size: meterBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
        }
        const words = new ArrayBuffer(64);
        const u = new Uint32Array(words);
        const f = new Float32Array(words);
        u[0] = image.width;
        u[1] = image.height;
        u[2] = lineFilter.lineOnly ? 1 : 0;
        u[3] = 0;
        f[4] = lineFilter.exposure;
        f[5] = lineFilter.hue.thin[0];
        f[6] = lineFilter.hue.thin[1];
        f[7] = lineFilter.hue.from;
        f[8] = lineFilter.hue.thick[0];
        f[9] = lineFilter.hue.thick[1];
        f[10] = lineFilter.rest[0];
        f[11] = lineFilter.rest[1];
        f[12] = lineFilter.rest[2];
        f[13] = lineFilter.core;
        f[14] = lineFilter.heat;
        f[15] = step.exposure.gain > 0 ? step.exposure.gain : 1;
        device.queue.writeBuffer(uniformBuf, 0, words);
        const group = device.createBindGroup({
          layout: built.value.groupLayout,
          entries: [
            { binding: 0, resource: { buffer: uniformBuf } },
            { binding: 1, resource: { buffer: image.buffer } },
            { binding: 2, resource: { buffer: meterBuf } },
            { binding: 3, resource: { buffer: screenBuf } },
          ],
        });
        const pass = step.encoder.beginComputePass({ label: 'Develop Petrova camera picture' });
        pass.setPipeline(pipe);
        pass.setBindGroup(0, group);
        pass.dispatchWorkgroups(Math.ceil(image.width / 8), Math.ceil(image.height / 8), 1);
        pass.end();
        return { width: image.width, height: image.height, buffer: screenBuf, meter: meterBuf };
      }, cause => ({ kind: 'outside-law', law: 'petrova-gpu', says: 'Could not run Petrova GPU camera. ' + String(cause) } as const));
    },
  });
}

export function cameraFrameInSpace(
  frame: Pick<FlatFrame, 'camera' | 'frames' | 'reading'>,
  space: FlatSpace,
  starPositionM: Vec3 = [0, 0, 0],
): SystemCameraFrame {
  const { camera, frames } = frame;
  let targetFrame = space.frame;
  if (targetFrame.id !== frames.scene.id) {
    for (const known of frames.known) {
      if (known.id === targetFrame.id) {
        targetFrame = known;
        break;
      }
    }
  }
  const place = convert(cameraPlace(camera, frames), targetFrame);
  const unitM = targetFrame.unitPc * METRES_PER_PC;
  const eyeM: Vec3 = [
    ((place.cell[0]! - space.cell[0]!) * targetFrame.cellSize + place.offset[0]!) * unitM - starPositionM[0],
    ((place.cell[1]! - space.cell[1]!) * targetFrame.cellSize + place.offset[1]!) * unitM - starPositionM[1],
    ((place.cell[2]! - space.cell[2]!) * targetFrame.cellSize + place.offset[2]!) * unitM - starPositionM[2],
  ];
  // source: projection.ts sight(): viewAxes gives [right, down, back]; Petrova shaders expect [right, up, ahead].
  const axes = viewAxes(camera, frames, targetFrame);
  const right = axes[0]!;
  const down = axes[1]!;
  const back = axes[2]!;
  return {
    eyeM,
    rows: [
      [right[0], right[1], right[2]],
      [-down[0], -down[1], -down[2]],
      [-back[0], -back[1], -back[2]],
    ],
    focalPx: frame.reading?.eye.focalPx ?? cameraFocalPx(camera),
    widthPx: camera.width,
    heightPx: camera.height,
  };
}

function recordKey(record: PetrovaSystemRecord): string {
  return `${record.address}@${record.star.starSeed}:${record.quarry.id}:${record.quarry.orbitAngleAtEpochRad.toFixed(6)}:${record.strandCount}`;
}

export async function openStarLifeHost(lease: Lease): Promise<Host<FlatFrame>> {
  const formatAns = attempt(
    () => navigator.gpu.getPreferredCanvasFormat(),
    cause => ({ kind: 'petrova-gpu' as const, message: 'Could not read canvas format. ' + String(cause), cause }),
  );
  const passResult: Result<PetrovaPass, PetrovaGpuFault> = formatAns.ok
    ? await openPetrovaPass(lease.device)
    : formatAns;
  const canvasFormat: GPUTextureFormat = formatAns.ok ? formatAns.value : 'bgra8unorm';
  return new StarLifeBodyHost(lease.device, passResult, canvasFormat);
}

export const starLifeLater = (lease: Lease): Host<FlatFrame> => laterHost({
  name: 'body', needs: ['scene', 'camera', 'frames', 'reading', 'pass'],
  asks: ({ scene }) => scene.spaces.some(space => !!(space as StarLifeSpace).starLife?.length), open: () => openStarLifeHost(lease),
});

export class StarLifeBodyHost implements Host<FlatFrame> {
  readonly name = 'body' as const;
  readonly needs = ['scene', 'camera', 'frames', 'reading', 'pass'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  drawnRows = 0;
  private readonly arcs = new BoundedMap<string, CachedArc>(MAX_CACHED_ARCS);
  private prepared = false;

  constructor(
    private readonly device: GPUDevice,
    private readonly passResult: Result<PetrovaPass, PetrovaGpuFault>,
    private readonly canvasFormat: GPUTextureFormat,
  ) {}

  get bytes(): number {
    return this.passResult.ok ? this.passResult.value.bytes : 0;
  }

  get waiting(): boolean {
    return false;
  }

  private fault(frame: FlatFrame, says: string): false {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(says)) faults.push(says);
    return false;
  }

  private arcFor(record: PetrovaSystemRecord, camera: SystemCameraFrame): Result<CachedArc, PetrovaRecordFault> {
    const key = recordKey(record);
    const cached = this.arcs.get(key);
    if (cached) return succeeded(cached);
    const ask = arcAskForRecord(record);
    if (!ask.ok) return ask;
    const made = makeArc(ask.value);
    const stars = farStars(
      {
        rows: camera.rows,
        focal: camera.focalPx,
        width: camera.widthPx,
        height: camera.heightPx,
      },
      (record.star.starSeed >>> 0) || 5,
    );
    const entry: CachedArc = { key, made, stars };
    this.arcs.set(key, entry);
    return succeeded(entry);
  }

  private activeEntries(frame: FlatFrame): { readonly space: FlatSpace; readonly entry: StarLifeSpaceEntry }[] {
    const out: { readonly space: FlatSpace; readonly entry: StarLifeSpaceEntry }[] = [];
    for (const space of frame.scene.spaces) {
      const list = (space as StarLifeSpace).starLife;
      if (!list?.length) continue;
      for (const entry of list) out.push({ space, entry });
    }
    return out;
  }

  giveLight(frame: FlatFrame, scene: LightScene, channels: Channels): Answer<void> {
    const reading = frame.reading;
    if (!reading) return succeeded(undefined);
    for (const { space, entry } of this.activeEntries(frame)) {
      const cam = cameraFrameInSpace(frame, space, entry.starPositionM);
      const cached = this.arcFor(entry.record, cam);
      const made = cached.ok ? cached.value.made : undefined;
      const gave = giveStarLifeLight(scene, channels, entry.record, cam, reading.eye.time, made);
      if (!gave.ok) return gave;
    }
    return succeeded(undefined);
  }

  prepare(frame: FlatFrame): boolean {
    this.drawnRows = 0;
    this.prepared = false;
    const petrovaEntries = this.activeEntries(frame).filter(
      item => item.entry.view === 'petrova' || item.entry.view === 'petrova-line-only',
    );
    if (!petrovaEntries.length) return false;
    if (!this.passResult.ok) return this.fault(frame, this.passResult.error.message);
    const pass = this.passResult.value;

    let chosen = petrovaEntries[0]!;
    let bestAngular = -1;
    let chosenCam = cameraFrameInSpace(frame, chosen.space, chosen.entry.starPositionM);
    for (const item of petrovaEntries) {
      const cam = item === chosen ? chosenCam : cameraFrameInSpace(frame, item.space, item.entry.starPositionM);
      const distM = Math.max(item.entry.record.star.radiusM, Math.hypot(cam.eyeM[0], cam.eyeM[1], cam.eyeM[2]));
      const angular = (item.entry.record.quarry.orbitAu * PHYSICS.astronomicalUnitM) / distM;
      if (angular > bestAngular) {
        bestAngular = angular;
        chosen = item;
        chosenCam = cam;
      }
    }

    const { record } = chosen.entry;
    const arcRes = this.arcFor(record, chosenCam);
    if (!arcRes.ok) {
      return this.fault(frame, arcRes.error.kind === 'no-active-arc' ? arcRes.error.why : 'Imagined life is off.');
    }
    const uploaded = pass.uploadArc(arcRes.value.key, arcRes.value.made, arcRes.value.stars);
    if (!uploaded.ok) return this.fault(frame, uploaded.error.message);

    const moment = frame.reading?.eye.time ?? chosen.entry.moment;
    const view = petrovaViewAt(record, chosenCam, moment);
    const frameInput: PetrovaFrameInput = {
      eye: view.eye,
      scene: view.scene,
      skyAxes: view.skyAxes,
      stillEyeRadii: view.stillEyeRadii,
      orbitTurnRad: view.orbitTurnRad,
      starRadiusM: record.star.radiusM,
      outboundCellsPerS: record.face.arc.outboundCellsPerS,
      inboundCellsPerS: record.face.arc.inboundCellsPerS,
      veilsEnabled: record.veilsEnabled,
      now: moment,
      epoch: record.epoch,
      stepS: 0,
      lineFilter: record.lineFilter,
    };

    const submitted = attempt(() => {
      const encoder = this.device.createCommandEncoder({ label: 'petrova offscreen' });
      const off = pass.encodeOffscreen(encoder, frameInput);
      if (!off.ok) return off;
      if (!off.value) return off;
      this.device.queue.submit([encoder.finish()]);
      return off;
    }, cause => ({ kind: 'petrova-gpu' as const, message: 'Could not submit Petrova offscreen passes. ' + String(cause), cause }));
    if (!submitted.ok) return this.fault(frame, submitted.error.message);
    if (!submitted.value.ok) return this.fault(frame, submitted.value.error.message);
    if (!submitted.value.value) return false;
    this.prepared = true;
    this.drawnRows = 1;
    return true;
  }

  draw(frame: FlatFrame): boolean {
    if (!this.prepared || !this.passResult.ok || !frame.pass) return false;
    const drawn = this.passResult.value.drawPictureIntoPass(frame.pass, this.canvasFormat, true);
    if (!drawn.ok) return this.fault(frame, drawn.error.message);
    return drawn.value;
  }

  destroy(): void {
    this.prepared = false;
    if (this.passResult.ok) this.passResult.value.destroy();
    this.arcs.clear();
  }
}
