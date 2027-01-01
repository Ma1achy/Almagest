import { succeeded, type Result } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { cameraFocalPx } from '../camera/flight/state';
import type { FlatView } from '../debug-picture/view';
import type { FlatFrame, Host, HostName } from '../frame/hosts';
import type { Channels } from '../picture/bands';
import type { LightScene } from '../picture/contract';
import { attachMemoryReader, detachMemoryReader } from '../memory/inspect';
import type { StoreBudget } from '../memory/types';
import type { ChipStore } from '../memory/arena.gpu';
import { attachCrowdReader } from './inspect';
import { emitCrowdsToLightScene, type CrowdLightLighting, type CrowdMeshGeometry } from './light';
import { packCrowdScene, type PackedCrowd } from './pack';
import { CrowdPipeline, openCrowdPipeline } from './pipeline.gpu';
import { buildReferenceHiz, evaluateReferenceCrowd } from './reference';
import {
  ALL_CROWD_SWITCHES,
  type CrowdCounts,
  type CrowdFault,
  type CrowdSceneInput,
  type CrowdSwitches,
} from './types';

export interface CrowdFramePayload {
  readonly input: CrowdSceneInput;
  readonly lighting: CrowdLightLighting;
  readonly geometries?: ReadonlyMap<string, CrowdMeshGeometry>;
  readonly depthInput?: { readonly data: Float32Array<ArrayBuffer>; readonly width: number; readonly height: number };
  readonly overlayMode?: 'lit' | 'levels' | 'growth';
  readonly view?: FlatView;
}

const DEFAULT_LIGHTING: CrowdLightLighting = {
  sunDir: [0.4, 0.75, -0.52],
  sunIrradianceWm2: [2.4, 2.2, 1.9],
  skyIrradianceWm2: [0.3, 0.4, 0.6],
};

function faultText(fault: CrowdFault): string {
  switch (fault.kind) {
    case 'invalid-crowd': return fault.says;
    case 'crowd-limit': return `Crowd buffer ${fault.bytes} bytes exceeds limit ${fault.limitBytes} bytes`;
    case 'crowd-device': return `${fault.label}: ${String(fault.cause)}`;
  }
}

export async function openCrowdHost(
  device: GPUDevice,
  format: GPUTextureFormat,
  options: { readonly host?: HostName; readonly store?: ChipStore; readonly budget?: StoreBudget } = {},
): Promise<Result<CrowdHost, CrowdFault>> {
  const opened = await openCrowdPipeline(device, format, options);
  if (!opened.ok) return opened;
  return succeeded(new CrowdHost(device, opened.value, options.host ?? 'body'));
}

export class CrowdHost implements Host<FlatFrame> {
  readonly needs = ['scene', 'camera', 'views', 'pass', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  drawnRows = 0;
  private payload?: CrowdFramePayload;
  private packed?: PackedCrowd;
  private activeSwitches: CrowdSwitches = ALL_CROWD_SWITCHES;
  private referenceCounts?: CrowdCounts;
  private destroyed = false;

  constructor(
    private readonly device: GPUDevice,
    readonly pipeline: CrowdPipeline,
    readonly name: HostName = 'body',
  ) {
    attachCrowdReader({
      counts: () => this.pipeline.latestCounts ?? this.referenceCounts,
      switches: () => this.activeSwitches,
    });
    attachMemoryReader(this.pipeline.store.ledger);
  }

  get bytes(): number { return this.pipeline.bytes; }

  setPayload(payload: CrowdFramePayload | undefined): void {
    this.payload = payload;
    if (payload) this.activeSwitches = payload.input.switches;
  }

  private tell(frame: FlatFrame, says: string): false {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(says)) faults.push(says);
    return false;
  }

  prepare(frame: FlatFrame): boolean {
    this.drawnRows = 0;
    this.packed = undefined;
    if (this.destroyed || !this.payload) return false;
    const { input, depthInput, view } = this.payload;
    this.activeSwitches = input.switches;
    const focalPx = cameraFocalPx(frame.camera);
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    const packed = packCrowdScene(input, view ?? frame.points?.view, focalPx, limit);
    if (!packed.ok) return this.tell(frame, faultText(packed.error));
    const prepared = this.pipeline.prepare(packed.value, depthInput);
    if (!prepared.ok) return this.tell(frame, faultText(prepared.error));
    this.packed = packed.value;
    this.drawnRows = packed.value.instanceCount;
    return true;
  }

  encodeCompute(encoder: GPUCommandEncoder): Result<void, CrowdFault> {
    if (!this.packed) return succeeded(undefined);
    return this.pipeline.encodeCompute(encoder, this.packed);
  }

  draw(frame: FlatFrame): boolean {
    if (!this.packed || !this.payload || !frame.pass) return false;
    const lighting = this.payload.lighting ?? DEFAULT_LIGHTING;
    const drawn = this.pipeline.encodeDraw(frame.pass, this.packed, {
      sunDir: lighting.sunDir,
      sunIrradianceWm2: lighting.sunIrradianceWm2,
      skyIrradianceWm2: lighting.skyIrradianceWm2,
      overlayMode: this.payload.overlayMode ?? 'lit',
    });
    if (!drawn.ok) return this.tell(frame, faultText(drawn.error));
    return true;
  }

  giveLight(frame: FlatFrame, scene: LightScene, _channels: Channels): Answer<void> {
    if (this.destroyed || !this.payload) return succeeded(undefined);
    const { input, lighting, geometries, depthInput, view } = this.payload;
    const activeView = view ?? frame.points?.view;
    const hiz = depthInput && input.switches.occlusionCull
      ? buildReferenceHiz(depthInput.data, depthInput.width, depthInput.height)
      : undefined;
    const ref = evaluateReferenceCrowd(input, activeView, scene.view.focalPx, hiz);
    this.referenceCounts = { ...ref.counts, bufferBytes: this.packed?.bufferBytes ?? 0 };
    emitCrowdsToLightScene(input, ref.visible, scene, activeView, lighting, geometries);
    return succeeded(undefined);
  }

  submitted(): void {
    this.pipeline.submitted();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    attachCrowdReader(undefined);
    detachMemoryReader(this.pipeline.store.ledger);
    this.pipeline.destroy();
  }
}
