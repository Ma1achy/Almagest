import { attempt, attemptAsync, failed, succeeded, unhandled, type Result } from '../../../../../src/core/result';
import { convert, PC_PER_KM, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { heard } from '../../../../../src/core/workers/spawn';
import type { AnswerFault, Face, Faces, PlaceAsked, Take } from '../../../../../src/universe/address/faces';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { cameraFocalPx, cameraPlace } from '../../../../../src/engine/render/camera/flight/state';
import { viewAxes } from '../../../../../src/engine/render/camera/flight/view-axes';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import type { Lease } from '../../../../../src/engine/render/gpu/lease.gpu';
import { buildProceduralSphereAtlas, type LocalSample, type PackedAtlas } from './bounds';
import { buildWorldRecordFromFaces, openGroundFaces, watchGroundChanges, type GroundFaceBundle } from './from-faces';
import { GroundHost, groundHostMessage, openGroundHost, type GroundHostFault } from './host.gpu';
import type { GroundCamera, GroundDebugView, GroundWorldRecord } from './records';
import { packGroundSceneData } from './scene-data';
import { groundDoctorCheck, groundWhyLines, type GroundDoctorStatus } from './tools';

type GroundFaceValue = Faces['ground'] extends Face<infer T> ? T : never;

export interface GroundPictureOptions {
  readonly canvasFormat?: GPUTextureFormat;
  readonly depthFormat?: GPUTextureFormat;
  readonly debugView?: GroundDebugView;
  readonly useConeStart?: boolean;
  readonly useSubBlocks?: boolean;
}

interface BodyTarget {
  readonly address: string;
  readonly frameIndex: number;
}

interface OpenedBody {
  readonly ground: GroundFaceValue;
  readonly faces: GroundFaceBundle;
  readonly atlas: PackedAtlas;
  readonly sceneData: Float32Array<ArrayBuffer>;
  readonly world: GroundWorldRecord;
  readonly host: GroundHost;
  uploaded: boolean;
}

interface BodyEntry {
  readonly address: string;
  readonly moment: PlaceAsked['moment'];
  opened?: Result<OpenedBody, AnswerFault | GroundHostFault>;
  stopWatch?: () => void;
}

interface PreparedDraw {
  readonly address: string;
  readonly host: GroundHost;
  readonly distanceM: number;
}

function answerFaultText(error: AnswerFault): string {
  switch (error.kind) {
    case 'not-in-yet': return `Not in yet: ${error.face} (${error.asker})`;
    case 'off': return `${error.giver} is off, so ${error.face} is unavailable`;
    case 'circle': return `Circular face dependency: ${error.path.join(', ')}`;
    case 'not-loaded': return `${error.face} failed to load: ${error.why}`;
    case 'part-not-in-yet': return `Not in yet: ${error.what}`;
    case 'nothing-there': return `Nothing there: ${error.what} at ${error.address}`;
    case 'outside-law': return `${error.law}: ${error.says}`;
    default: return unhandled(error);
  }
}

function pictureFaultText(error: AnswerFault | GroundHostFault): string {
  switch (error.kind) {
    case 'pipeline':
    case 'ground-device':
    case 'ground-limit':
      return groundHostMessage(error);
    case 'not-in-yet':
    case 'off':
    case 'circle':
    case 'not-loaded':
    case 'part-not-in-yet':
    case 'nothing-there':
    case 'outside-law':
      return answerFaultText(error);
    default:
      return unhandled(error);
  }
}

function bodyCameraFromFrame(frame: FlatFrame, frameIndex: number): Result<{ readonly camera: GroundCamera; readonly distanceM: number }, AnswerFault> {
  const space = frame.scene.spaces[frameIndex];
  if (!space) {
    return failed({ kind: 'part-not-in-yet', what: 'body coordinate space for ground tracing' });
  }
  let targetFrame = space.frame;
  if (targetFrame.id !== frame.frames.scene.id) {
    for (const known of frame.frames.known) {
      if (known.id === targetFrame.id) { targetFrame = known; break; }
    }
  }
  const metresPerUnit = (targetFrame.unitPc * 1000) / PC_PER_KM;
  const placed = convert(cameraPlace(frame.camera, frame.frames), targetFrame);
  const [ax0, ax1, ax2] = viewAxes(frame.camera, frame.frames, targetFrame);
  const eyeM: Vec3 = [
    ((placed.cell[0] - space.cell[0]) * targetFrame.cellSize + placed.offset[0]) * metresPerUnit,
    ((placed.cell[1] - space.cell[1]) * targetFrame.cellSize + placed.offset[1]) * metresPerUnit,
    ((placed.cell[2] - space.cell[2]) * targetFrame.cellSize + placed.offset[2]) * metresPerUnit,
  ];
  const right: Vec3 = [ax0![0], ax0![1], ax0![2]];
  const down: Vec3 = [-ax1![0], -ax1![1], -ax1![2]];
  const forward: Vec3 = [-ax2![0], -ax2![1], -ax2![2]];
  return succeeded({
    camera: {
      eyeM,
      right,
      down,
      forward,
      focalPx: cameraFocalPx(frame.camera),
      widthPx: frame.camera.width,
      heightPx: frame.camera.height,
      nearM: 0.05,
    },
    distanceM: Math.hypot(eyeM[0], eyeM[1], eyeM[2]),
  });
}

function collectVisibleBodies(frame: FlatFrame): readonly BodyTarget[] {
  const reading = frame.reading;
  if (!reading) return [];
  const seen = new Map<string, number>();
  if (reading.soil) {
    for (const batch of reading.soil.batches) {
      if (!seen.has(batch.address)) seen.set(batch.address, batch.frame);
    }
  }
  let first = 0;
  for (const item of reading.made ?? []) {
    const start = first;
    first = item.ends[0] ?? first;
    if (item.level !== 'ground' || item.pendingGround || first <= start) continue;
    const parts = placeParts(item.address);
    if (!parts.ok || !parts.value.body) continue;
    const bodyAddress = placeKey({ ...parts.value, ground: undefined });
    if (seen.has(bodyAddress)) continue;
    const spaceIdx = frame.scene.patches.words[start * frame.scene.patches.stride + 7] ?? 0;
    seen.set(bodyAddress, spaceIdx);
  }
  return [...seen.entries()].map(([address, frameIndex]) => ({ address, frameIndex }));
}

export class GroundPictureHost implements Host<FlatFrame> {
  readonly name = 'body' as const;
  readonly needs = ['scene', 'reading', 'pass'] as const;
  readonly reusable = false;
  readonly chipMs = null;
  waiting = false;
  drawnRows = 0;

  private readonly bodies = new Map<string, BodyEntry>();
  private readonly prepared: PreparedDraw[] = [];
  private readonly reported = new Set<string>();
  private debugView: GroundDebugView;
  private readonly useConeStart: boolean;
  private readonly useSubBlocks: boolean;
  private readonly canvasFormat: GPUTextureFormat;
  private readonly depthFormat: GPUTextureFormat;
  private destroyed = false;

  constructor(
    private readonly device: GPUDevice,
    private readonly take: Take,
    options: GroundPictureOptions = {},
  ) {
    this.debugView = options.debugView ?? 'full';
    this.useConeStart = options.useConeStart ?? true;
    this.useSubBlocks = options.useSubBlocks ?? true;
    this.canvasFormat = options.canvasFormat
      ?? (typeof navigator !== 'undefined' && navigator.gpu ? navigator.gpu.getPreferredCanvasFormat() : 'bgra8unorm');
    this.depthFormat = options.depthFormat ?? 'depth32float';
  }

  get bytes(): number {
    let sum = 0;
    for (const entry of this.bodies.values()) {
      if (entry.opened?.ok) sum += entry.opened.value.host.bytes;
    }
    return sum;
  }

  setDebugView(view: GroundDebugView): void {
    this.debugView = view;
  }

  whyLines(address: string): readonly string[] {
    const entry = this.bodies.get(address);
    if (!entry?.opened?.ok) return ['Ground body not opened yet at ' + address];
    return groundWhyLines(entry.opened.value.world, entry.opened.value.host.lastCounts ?? undefined);
  }

  doctorCheck(): GroundDoctorStatus {
    for (const entry of this.bodies.values()) {
      if (entry.opened?.ok && entry.opened.value.host.lastCounts) {
        return groundDoctorCheck(entry.opened.value.host.lastCounts);
      }
    }
    return groundDoctorCheck(null);
  }

  private tell(frame: FlatFrame, error: AnswerFault | GroundHostFault, address?: string): false {
    const faults = frame.reading?.faults;
    if (!faults) return false;
    const text = 'Ground ' + (address ? address + ' ' : '') + pictureFaultText(error);
    if (!faults.includes(text)) {
      faults.push(text);
      this.reported.add(text);
    }
    return false;
  }

  private clearReported(frame: FlatFrame): void {
    const faults = frame.reading?.faults;
    if (faults) {
      for (const text of this.reported) {
        const i = faults.indexOf(text);
        if (i >= 0) faults.splice(i, 1);
      }
    }
    this.reported.clear();
  }

  private ensureBody(asked: PlaceAsked, wake?: () => void): BodyEntry {
    const existing = this.bodies.get(asked.address);
    if (existing && existing.moment === asked.moment) return existing;
    if (existing) this.dropBody(asked.address);
    const entry: BodyEntry = { address: asked.address, moment: asked.moment };
    this.bodies.set(asked.address, entry);
    heard(this.openBody(asked, entry, wake), 'Opening ground body at ' + asked.address);
    return entry;
  }

  private async openBody(asked: PlaceAsked, entry: BodyEntry, wake?: () => void): Promise<void> {
    const loaded = await attemptAsync(async (): Promise<Result<OpenedBody, AnswerFault | GroundHostFault>> => {
      const groundFace = await this.take('ground');
      if (!groundFace.ok) return groundFace;
      const ground = await groundFace.value.of(asked);
      if (!ground.ok) return ground;

      const faces = await openGroundFaces(this.take, asked);
      if (!faces.ok) return faces;

      const host = await openGroundHost(this.device, this.canvasFormat, { depthFormat: this.depthFormat });
      if (!host.ok) return host;

      const radiusM = ground.value.radiusM;
      const sampleSphere = (dir: readonly [number, number, number], texelWidthM: number): LocalSample => {
        const ans = ground.value.at({ direction: [dir[0], dir[1], dir[2]], cellM: Math.max(texelWidthM, 1) });
        if (!ans.ok) return { heightM: 0 };
        return { heightM: ans.value.heightM };
      };
      const atlas = buildProceduralSphereAtlas(radiusM, sampleSphere, 0);
      const spot = { direction: [0, 0, 1] as Vec3, cellM: Math.max(radiusM / 256, 1) };
      const world = buildWorldRecordFromFaces(faces.value, spot, {
        seed: ground.value.land?.seed ?? 1,
        radiusM,
        gravityMS2: ground.value.land?.gravity ?? 9.81,
        globalLowM: atlas.lowM - Math.max(100, radiusM * 0.002),
        globalHighM: atlas.highM + Math.max(100, radiusM * 0.002),
        maxSteep: Math.max(atlas.maxSteep, 1.5),
      });
      if (!world.ok) {
        host.value.destroy();
        return world;
      }
      const sceneData = packGroundSceneData(world.value);
      return succeeded({
        ground: ground.value,
        faces: faces.value,
        atlas,
        sceneData,
        world: world.value,
        host: host.value,
        uploaded: false,
      });
    }, cause => ({ kind: 'not-loaded', face: 'ground', why: String(cause) } as const));

    if (this.destroyed || this.bodies.get(asked.address) !== entry) {
      if (loaded.ok && loaded.value.ok) loaded.value.value.host.destroy();
      return;
    }
    entry.opened = loaded.ok ? loaded.value : loaded;
    const watch = await watchGroundChanges(this.take, asked.address, () => {
      if (this.bodies.get(asked.address) === entry) {
        this.dropBody(asked.address);
        wake?.();
      }
    });
    if (watch.ok) entry.stopWatch = watch.value;
    wake?.();
  }

  private dropBody(address: string): void {
    const entry = this.bodies.get(address);
    if (!entry) return;
    entry.stopWatch?.();
    if (entry.opened?.ok) entry.opened.value.host.destroy();
    this.bodies.delete(address);
  }

  prepare(frame: FlatFrame): boolean {
    this.waiting = false;
    this.drawnRows = 0;
    this.prepared.length = 0;
    this.clearReported(frame);

    const reading = frame.reading;
    if (!reading) return false;
    const targets = collectVisibleBodies(frame);
    if (!targets.length) return false;

    const activeAddresses = new Set<string>();
    const wake = frame.surface?.wake;
    const readyDraws: { target: BodyTarget; body: OpenedBody; camera: GroundCamera; distanceM: number }[] = [];

    for (const target of targets) {
      activeAddresses.add(target.address);
      const entry = this.ensureBody({ address: target.address, moment: reading.eye.time }, wake);
      if (!entry.opened) {
        this.waiting = true;
        continue;
      }
      if (!entry.opened.ok) {
        this.tell(frame, entry.opened.error, target.address);
        continue;
      }
      const cam = bodyCameraFromFrame(frame, target.frameIndex);
      if (!cam.ok) {
        this.tell(frame, cam.error, target.address);
        continue;
      }
      readyDraws.push({ target, body: entry.opened.value, camera: cam.value.camera, distanceM: cam.value.distanceM });
    }

    for (const address of [...this.bodies.keys()]) {
      if (!activeAddresses.has(address)) this.dropBody(address);
    }

    if (!readyDraws.length) return false;
    readyDraws.sort((a, b) => b.distanceM - a.distanceM);

    const traced = attempt(() => {
      const encoder = this.device.createCommandEncoder({ label: 'ground-picture-trace' });
      for (const item of readyDraws) {
        const { body, camera, target, distanceM } = item;
        if (!body.uploaded) {
          const upAtlas = body.host.uploadAtlas(body.atlas);
          if (!upAtlas.ok) return upAtlas;
          const upScene = body.host.uploadSceneData(body.sceneData);
          if (!upScene.ok) return upScene;
          body.uploaded = true;
        }
        const enc = body.host.encodeTrace(encoder, body.world, camera, {
          useConeStart: this.useConeStart,
          useSubBlocks: this.useSubBlocks,
          debugView: this.debugView,
        });
        if (!enc.ok) return enc;
        this.prepared.push({ address: target.address, host: body.host, distanceM });
        this.drawnRows += body.host.dispatchCounts.pixels;
      }
      this.device.queue.submit([encoder.finish()]);
      return succeeded(undefined);
    }, cause => ({ kind: 'ground-device', cause, message: `Ground picture trace failed: ${String(cause)}` } as const));

    if (!traced.ok) return this.tell(frame, traced.error);
    if (!traced.value.ok) return this.tell(frame, traced.value.error);
    return this.prepared.length > 0;
  }

  draw(frame: FlatFrame): boolean {
    const { pass } = frame;
    if (!pass) return this.tell(frame, { kind: 'part-not-in-yet', what: 'render pass for ground picture' });
    if (!this.prepared.length) return false;
    let anyDrawn = false;
    for (const item of this.prepared) {
      const blitted = item.host.encodeBlit(pass);
      if (!blitted.ok) {
        this.tell(frame, blitted.error, item.address);
        continue;
      }
      anyDrawn = true;
    }
    return anyDrawn;
  }

  destroy(): void {
    this.destroyed = true;
    this.prepared.length = 0;
    for (const address of [...this.bodies.keys()]) this.dropBody(address);
  }
}

export async function openGroundPicture(
  lease: Lease,
  take: Take,
  options: GroundPictureOptions = {},
): Promise<Host<FlatFrame>> {
  return new GroundPictureHost(lease.device, take, options);
}
