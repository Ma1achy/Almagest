import type { SurveyPresetConfig } from '../../../makers/cosmos/galaxy/spectrum/spectra';

export interface PointSourceBuffer {
  readonly records: GPUBuffer;
  readonly count: number;
  readonly bandIds: Readonly<SurveyPresetConfig['bandIds']>;

  readonly pixelScaleArcsec: number;
}
