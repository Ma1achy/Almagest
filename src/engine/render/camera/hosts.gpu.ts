import type { PicturePart } from '../frame/guests';
import type { FlatFrame, Host, HostName } from '../frame/hosts';
import type { Lease } from '../gpu/context.gpu';
import { depthOfFieldRangeM, focusBreathingScale } from './capture/focus';
import { builtInInstrumentRecords } from './capture/presets';
import type { CameraStageSwitches, InstrumentRecord } from './capture/records';
import { CameraPictureChain, type GpuCameraChain } from './picture-chain.gpu';
import { computeCameraPixelScaleArcsec } from './optics';

export interface CameraHostHandle extends Host<FlatFrame> {
  readonly cameraChain: GpuCameraChain;
  setInstrument(instrument: InstrumentRecord): void;
  setStages(stages: CameraStageSwitches): void;
}

export abstract class ChainFrameHost implements CameraHostHandle {
  abstract readonly name: HostName;
  readonly needs = ['camera', 'scene', 'force'] as const;
  readonly chipMs = null;
  readonly cameraChain: CameraPictureChain;
  protected instrument: InstrumentRecord;
  protected stages: CameraStageSwitches;

  constructor(device: GPUDevice, instrument: InstrumentRecord, stages: CameraStageSwitches = {}) {
    this.instrument = instrument;
    this.stages = stages;
    this.cameraChain = new CameraPictureChain(device, instrument, stages);
  }

  get bytes() { return this.cameraChain.bytes; }

  setInstrument(instrument: InstrumentRecord) {
    this.instrument = instrument;
    this.cameraChain.setInstrument(instrument);
  }

  setStages(stages: CameraStageSwitches) {
    this.stages = stages;
    this.cameraChain.setStages(stages);
  }

  abstract prepare(frame: FlatFrame): boolean;

  draw(frame: FlatFrame): boolean {
    return frame.camera.width > 0 && frame.camera.height > 0;
  }

  destroy() {
    this.cameraChain.destroy();
  }
}

export class LensHost extends ChainFrameHost {
  readonly name = 'lens' as const;
  lastFocus = { nearM: 0, farM: Infinity, hyperfocalM: Infinity, breathingScale: 1 };

  constructor(device: GPUDevice, instrument: InstrumentRecord = builtInInstrumentRecords().camera50!, stages: CameraStageSwitches = {}) {
    super(device, instrument, stages);
  }

  prepare(frame: FlatFrame): boolean {
    const fNumber = this.instrument.focus.fNumber ?? this.instrument.exposure.fNumber;
    const dof = depthOfFieldRangeM(this.instrument.focus.focusDistanceM, this.instrument.lens.focalLengthMm, fNumber);
    this.lastFocus = {
      ...dof,
      breathingScale: focusBreathingScale(this.instrument.focus.focusDistanceM, this.instrument.lens.focalLengthMm, this.instrument.lens.breathing),
    };
    return frame.camera.width > 0 && frame.camera.height > 0 && this.stages.lensAndStars !== false;
  }
}

export class TelescopeHost extends ChainFrameHost {
  readonly name = 'telescope' as const;
  lastPixelScaleArcsec = 0;

  constructor(device: GPUDevice, instrument: InstrumentRecord = builtInInstrumentRecords().hubble!, stages: CameraStageSwitches = {}) {
    super(device, instrument, stages);
  }

  prepare(frame: FlatFrame): boolean {
    if (this.instrument.pupil) {
      const pixelUm = this.instrument.medium.kind === 'digital' ? this.instrument.medium.pixelSizeUm : 10;
      this.lastPixelScaleArcsec = computeCameraPixelScaleArcsec({
        focalLengthM: this.instrument.pupil.focalLengthM,
        pixelSizeUm: pixelUm,
      });
    }
    return frame.camera.width > 0 && frame.camera.height > 0;
  }
}

export async function openLensHost(lease: Lease, instrument?: InstrumentRecord, stages?: CameraStageSwitches): Promise<LensHost> {
  return new LensHost(lease.device, instrument, stages);
}

export async function openTelescopeHost(lease: Lease, instrument?: InstrumentRecord, stages?: CameraStageSwitches): Promise<TelescopeHost> {
  return new TelescopeHost(lease.device, instrument, stages);
}

export function lensPicturePart(instrument?: InstrumentRecord, stages?: CameraStageSwitches): PicturePart {
  return { name: 'Lens optics', host: 'lens', open: lease => openLensHost(lease, instrument, stages) };
}

export function telescopePicturePart(instrument?: InstrumentRecord, stages?: CameraStageSwitches): PicturePart {
  return { name: 'Telescope optics', host: 'telescope', open: lease => openTelescopeHost(lease, instrument, stages) };
}
