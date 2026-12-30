import type { PicturePart } from '../frame/guests';
import type { FlatFrame, Host, HostName } from '../frame/hosts';
import type { Lease } from '../gpu/context.gpu';
import { depthOfFieldRangeM, focusBreathingScale } from './capture/focus';
import { DEFAULT_VISIBLE_BANDS } from './capture/input';
import { builtInInstrumentRecords } from './capture/presets';
import type { CameraStageSwitches, InstrumentRecord } from './capture/records';
import type { GpuCameraChain as PictureCameraChain } from '../picture/screen.gpu';
import { CameraPictureChain, type GpuCameraChain, type GpuRadianceTarget, type LampSeen } from './picture-chain.gpu';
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

export type SeenFrom = Pick<GpuRadianceTarget, 'meanRgb' | 'adaptingCdM2' | 'viewerS' | 'nearestDepthM' | 'behind'> & {
  readonly moment: bigint;
  readonly pixelScaleArcsec: number;
  readonly lamps: readonly LampSeen[];
};

export function chainForPicture(chain: CameraPictureChain, seen: () => SeenFrom): PictureCameraChain<unknown, unknown, unknown> {
  type Steps = { [Stage in 'optics' | 'sensor' | 'film' | 'look']: Parameters<CameraPictureChain[Stage]>[0] };
  const at = ({ encoder }: { readonly encoder: GPUCommandEncoder }) => ({ encoder, moment: seen().moment });
  return {
    optics: (scene, step) => {
      const { moment, lamps, ...facts } = seen();
      const sources = lamps.map(lamp => chain.brightSource(lamp, facts.pixelScaleArcsec));
      return chain.optics({ ...scene, bands: DEFAULT_VISIBLE_BANDS, channels: DEFAULT_VISIBLE_BANDS.length, ...facts, sources }, { encoder: step.encoder, moment });
     },
    sensor: (image, step) => chain.sensor(image as Steps['sensor'], at(step)),
    film: (signal, step) => chain.film(signal as Steps['film'], at(step)),
    look: (developed, step) => chain.look(developed as Steps['look'], at(step)),
  };
}
