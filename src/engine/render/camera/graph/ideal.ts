import { eyeBands, EYE_WAVELENGTHS_UM } from '../../../../core/physics/light/filters/cones';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { hardware } from './hardware';
import { leadBands } from '../../../../makers/cosmos/galaxy/spectrum/band-colours';
import { REGISTERED_BANDS } from '../../../../makers/cosmos/galaxy/spectrum/bands.gen';
import type { Look } from './look';
import { LOOKS, type LookId } from './looks';

export function installIdeal(o:ObsState) {
  Object.assign(o,{
    cameraPreset:'ideal_space', surveyStretch:undefined, exposureProgram:'Auto', meteringMode:'matrix', tonemapMode:undefined, look:undefined, showAtRest:undefined, spikeMode:'clean',
    bandIds:[...hardware.human_eye], bandPalette:undefined,
    bandWavelengthsUm:[.62662,.533175,.470887], bandLabels:['625 nm','555 nm','475 nm'],
    halphaNarrowbandWeight:0, autoExposure:false, presentMode:1, displayGainMult:1,
    stackCount:undefined, apertureDiameterM:undefined, exposureTimeSec:undefined, iso:undefined,
  });
}

export function installLook(o:ObsState, look:LookId) {
  installIdeal(o);
  const { recipe } = LOOKS[look] as Look;
  if (recipe) {
    const lead = leadBands(recipe.bands);
    Object.assign(o, { look, showAtRest: LOOKS[look].atRest, bandPalette: recipe.bands, bandIds: lead,
      bandWavelengthsUm: lead.map(id => REGISTERED_BANDS.find(band => band.id === id)!.effectiveWavelengthUm), bandLabels: lead });
    return;
  }
  Object.assign(o,{look, showAtRest:LOOKS[look].atRest, bandIds:[...eyeBands(LOOKS[look].hydrogen)],
    bandWavelengthsUm:EYE_WAVELENGTHS_UM, bandLabels:['Long cones','Middle cones','Short cones']});
}
