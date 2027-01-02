import type { SurveyPresetId } from '../../../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { PRESS_RELEASES } from '../capture/press-records';

export const releases = PRESS_RELEASES;

export function releaseFor(o: ObsState) {
  return o.pressProcessing && (!o.filmDevice || o.filmDevice==='telescope')
    ? releases.find(r=>r.survey===o.surveyPreset) : undefined;
}

export const presentation = [
  {name:'Per-filter asinh', citation:'Rector et al. 2007 §2', controls:['displayGainMult']},
  {name:'Chromatic ordering', citation:'Rector et al. 2007 §3', controls:[]},
  {name:'HDR shoulder + local contrast', citation:'Adapted from Lupton et al. 2004', controls:['pressShoulder','pressDetail']},
  {name:'Saturation + gamut fit', citation:'Our own fit', controls:['pressSaturation']},
] as const;

export function presentationSettings(o: ObsState) {
  const r=releaseFor(o);
  if (!r) return;
  return {
    balance:r.balance,
    shoulder:o.pressShoulder ?? r.shoulder,
    detail:o.pressDetail ?? .55,
    saturation:o.pressSaturation ?? r.saturation,
    vis:r.vis ?? 0,
    longCompression:r.longCompression ?? 0,
  };
}

export function installRelease(o: ObsState, survey: SurveyPresetId) {
  const r=releases.find(r=>r.survey===survey)!;
  Object.assign(o,{pressProcessing:true, pressShoulder:undefined, pressDetail:undefined, pressSaturation:undefined,
    presentMode:1, stackCount:16, exposureTimeSec:r.seconds, autoExposure:false, displayGainMult:1});
}
