import type { ObsState, SurveyPresetId } from '../photometric/types';

// RGB in descending wavelength order. These are display fits, not observatory
// calibrations. Each row uses three individual bandpasses, never a channelMix.
interface Release {
  name: string;
  survey: SurveyPresetId;
  press: true;
  reference: string;
  seconds: number;
  balance: [number, number, number];
  saturation: number;
  shoulder: number;
  vis?: number;
  longCompression?: number;
}

export const releases: readonly Release[] = [
  { name:'Hubble press', survey:'hst_acs_bvi', press:true, seconds:600,
    reference:'https://esahubble.org/images/heic0506a/',
    balance:[1.31,1.35,2.05], saturation:1.85, shoulder:3.65 },
  { name:'JWST press (NIRCam)', survey:'jwst_nircam', press:true, seconds:450,
    reference:'https://esawebb.org/images/potm2308b/',
    balance:[1.32,.74,1.08], saturation:2.25, shoulder:4.35, longCompression:.22 },
  { name:'JWST press (NIRCam+MIRI)', survey:'jwst_feast_rgb', press:true, seconds:450,
    reference:'https://esawebb.org/images/potm2308a/',
    balance:[1.46,.81,.93], saturation:1.65, shoulder:5.15, longCompression:.36 },
  { name:'Euclid ERO', survey:'euclid_ero', press:true, seconds:300,
    reference:'https://arxiv.org/abs/2405.13496',
    balance:[.84,.69,1.07], saturation:1.55, shoulder:3.45, vis:.65 },
  { name:'Roman press', survey:'roman_fornax_rgb', press:true, seconds:180,
    reference:'https://science.nasa.gov/asset/roman/fornax-a/',
    balance:[.65,.54,1.02], saturation:1.29, shoulder:3.5 },
];

export function releaseFor(o: ObsState) {
  return o.pressProcessing && (!o.filmDevice || o.filmDevice==='telescope')
    ? releases.find(r=>r.survey===o.surveyPreset) : undefined;
}

// The four nodes fuse into one fragment pass. The same parameter bindings
// drive the graph inspector and the shader, including restored permalinks.
export const presentation = [
  {name:'Per-filter asinh', citation:'Rector et al. 2007 §2', controls:['displayGainMult']},
  {name:'Chromatic ordering', citation:'Rector et al. 2007 §3', controls:[]},
  {name:'HDR shoulder + local contrast', citation:'Rosse · adapted from Lupton et al. 2004', controls:['pressShoulder','pressDetail']},
  {name:'Saturation + gamut fit', citation:'Rosse · release fit', controls:['pressSaturation']},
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
  Object.assign(o,{pressProcessing:true, compactBackground:true, enableDeepField:true, deepFieldDensity:2,
    pressShoulder:undefined, pressDetail:undefined, pressSaturation:undefined,
    presentMode:1, stackCount:16, exposureTimeSec:r.seconds, autoExposure:false, displayGainMult:1});
}
