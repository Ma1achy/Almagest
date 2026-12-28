import type { CameraState } from '../../../../../src/engine/render/camera/flight/state';
import type { ChannelChoice } from '../../../../../src/engine/render/camera/channel-choice';
import type { BandColour } from '../../../../../src/makers/cosmos/galaxy/spectrum/band-colours';
import { applyBandPalette, applyContinuousWavelength, applySurveyPreset, observeBands, syncInstrument } from '../../../../../src/engine/render/camera/settings';
import type { SurveyPresetId } from '../../../../../src/makers/cosmos/galaxy/spectrum/instrument-ids.gen';
import type { ProceduralGalaxyParams } from '../../../../../src/makers/cosmos/galaxy/types';
import type { ObsState } from '../../../../../src/makers/cosmos/galaxy/obs';

export function cameraSettings(state: { params: ProceduralGalaxyParams; camera: CameraState; obs: ObsState; customBands?: [string, string, string] }) {
  const self = {
    params: state.params,
    camera: state.camera,
    obs: state.obs,
    customBands: state.customBands ?? ([...state.obs.bandIds] as [string, string, string]),
    syncInstrument(): void {
      syncInstrument(self.camera, self.params, self.obs);
    },
    applySurveyPreset(pid: SurveyPresetId): void {
      applySurveyPreset(self, pid);
    },
    applyBandPalette(bands: readonly BandColour[]): string[] {
      return applyBandPalette(self, bands);
    },
    applyContinuousWavelength(centerUm: number): number {
      return applyContinuousWavelength(self.obs, centerUm);
    },
    observeBands(channels: readonly [ChannelChoice, ChannelChoice, ChannelChoice], whiteK?: number, tint?: [number, number, number]): void {
      observeBands(self.obs, channels, whiteK, tint);
    },
  };
  return self;
}
