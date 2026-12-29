import type { ObsState, PersistentGalaxyState } from '../../../makers/galaxy/types';
import { PHYSICAL_CAMERA_PRESETS } from '../camera-optics';
import { REGISTERED_BANDS, SURVEY_PRESETS } from '../../../makers/galaxy/spectra';
import { continuousWavelengthTriplet } from '../../../session/defaults';
import { CENTRE_UM, wavelengthLabel } from '../../../makers/galaxy/physics/spectrum/passband';
import { normaliseFilm } from '../../film/rig';

export const surveys = {
  sdss: 'sdss_opt', decals: 'legacy_grz', hst: 'hst_true_halpha', jwst: 'phangs_jwst',
  euclid: 'euclid_ero', roman: 'roman_wfi', galex: 'galex_uv',
} as const;

// The renderer still consumes the flat v4 fields. Keep one live copy and
// translate at the URL boundary, before resolving the camera and its pose.
export function graphLink(state: PersistentGalaxyState) {
  const {viewSurveyMode, surveyPreset, cameraPreset, filmDevice, ccdBleed,
    enableSaturationBleed, artefactMode, ...obs} = state.obs;
  return {...state, version:'galaxy-jepa-s0-v5', obs, graph:{
    version:1,
    device:{view:viewSurveyMode, survey:surveyPreset, instrument:cameraPreset, film:filmDevice},
    medium:{noise:'inherent', overflow:ccdBleed, bleed:enableSaturationBleed},
    effects:{legacyOverlay:artefactMode},
  }};
}

type Saved = PersistentGalaxyState & {
  graph?: ReturnType<typeof graphLink>['graph'];
  controls?: Record<string,unknown>;
};

export function restoreGraph(state: Saved) {
  const {graph,obs,controls={}}=state;
  if (graph) {
    if (graph.version!==1) throw Error('Unsupported observation graph');
    const {device,medium,effects}=graph;
    Object.assign(obs,{
      viewSurveyMode:device.view, surveyPreset:device.survey, cameraPreset:device.instrument,
      filmDevice:device.film, ccdBleed:medium.overflow, enableSaturationBleed:medium.bleed,
      artefactMode:effects.legacyOverlay,
    });
    delete state.graph;
  }
  // A composed film key is data from the link. Repair it before any compile.
  if (obs.filmDevice && obs.filmDevice!=='telescope') obs.filmDevice=normaliseFilm(obs.filmDevice);
  // Old links sometimes put UI ids in controls instead of storing the
  // resolved fields. Never run preset handlers: they clear manual overrides.
  const old=(key:string):unknown=>Reflect.get(obs,key) ?? controls[key];
  // Older film links also carried an inactive telescope pattern.
  const pattern=old('meteringMode');
  const film=obs.filmDevice && obs.filmDevice!=='telescope';
  const filmPattern=film && old('filmMeter');
  if (filmPattern==='whole') obs.meteringMode='matrix';
  else if (filmPattern==='spot' || filmPattern==='centre') obs.meteringMode=filmPattern;
  else if (pattern==='whole_frame' || pattern==='centre_weighted' || pattern==='spot_galaxy') {
    obs.meteringMode=film ? 'centre' : pattern==='whole_frame' ? 'matrix' : pattern==='spot_galaxy' ? 'spot' : 'centre';
  }
  Reflect.deleteProperty(obs,'filmMeter');
  const camera=old('cameraPreset') ?? old('instrumentPreset') ?? old('activeCameraLabel');
  if (typeof camera==='string' && Object.hasOwn(PHYSICAL_CAMERA_PRESETS,camera))
    obs.cameraPreset ??= camera as ObsState['cameraPreset'];
  const view=old('viewSurveyMode');
  if (typeof view==='string' && ['mode_a','sdss','decals','hst','jwst','euclid','roman','galex'].includes(view))
    obs.viewSurveyMode ??= view as ObsState['viewSurveyMode'];
  const survey=old('surveyPreset') ?? (obs.viewSurveyMode && obs.viewSurveyMode!=='mode_a'
    ? surveys[obs.viewSurveyMode] : undefined);
  if (survey==='custom_bands') {
    obs.surveyPreset='custom_bands';
    const ids=obs.bandIds ?? [old('bandR'),old('bandG'),old('bandB')];
    const bands=ids.map(id=>REGISTERED_BANDS.find(b=>b.id===id));
    if (bands.length===3 && bands.every(b=>!!b)) {
      obs.bandIds ??= bands.map(b=>b.id) as ObsState['bandIds'];
      obs.bandWavelengthsUm ??= bands.map(b=>b.effectiveWavelengthUm) as ObsState['bandWavelengthsUm'];
      obs.bandLabels ??= bands.map(b=>b.id) as ObsState['bandLabels'];
    }
  }
  if (typeof survey==='string' && Object.hasOwn(SURVEY_PRESETS,survey)) {
    const preset=SURVEY_PRESETS[survey as keyof typeof SURVEY_PRESETS];
    obs.surveyPreset ??= preset.id;
    obs.bandIds ??= [...preset.bandIds];
    obs.bandLabels ??= [...preset.bandLabels];
    obs.bandWavelengthsUm ??= [...preset.wavelengthsUm];
  }
  const lambda=old('log10LambdaUm') ?? old('lambdaReadout');
  if (typeof lambda==='number' && !obs.bandWavelengthsUm && (!survey || survey==='custom_lambda')) {
    obs.surveyPreset='custom_lambda';
    obs.bandIds=['custom_r','custom_g','custom_b'];
    obs.bandWavelengthsUm=continuousWavelengthTriplet(Math.min(CENTRE_UM[1],Math.max(CENTRE_UM[0],lambda)));
    obs.bandLabels=obs.bandWavelengthsUm.map(wavelengthLabel) as ObsState['bandLabels'];
  }
  const linear=old('linearCanonical');
  if (typeof linear==='boolean') obs.presentMode ??= linear ? 0 : 1;
  const bleed=old('enableSaturationBleed'), amount=old('ccdBleed'), effect=old('artefactMode');
  if (typeof bleed==='boolean') obs.enableSaturationBleed ??= bleed;
  if (typeof amount==='number') obs.ccdBleed ??= amount;
  if (obs.enableSaturationBleed) obs.ccdBleed ??= 1;
  if (effect==='none'||effect==='ghost'||effect==='cosmic'||effect==='trail') obs.artefactMode ??= effect;
  // Detector noise is intrinsic. Never reinterpret the old switch as Freeze.
  Reflect.deleteProperty(obs,'enableDetectorNoise');
}
