import { filmCamera } from '../photometric/film/camera';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix } from '../core/camera';
import { imaxFilms } from '../../data/devices/imax';
import {hardware} from './hardware';
import { LOOKS, type LookId } from './looks';
import { eyeBands, EYE_WAVELENGTHS_UM } from '../photometric/physics/cones';
import { installRelease, presentation, releaseFor, releases } from './press';
import { automaticSeconds, filmDevice, type FilmId } from '../photometric/film/device';
import { filmName } from '../photometric/film/rig';
import { defects, type Defect } from '../photometric/film/parameters';
import { defaultSpikeModeForCameraPreset, PHYSICAL_CAMERA_PRESETS } from '../photometric/camera-optics';
import { SURVEY_PRESETS } from '../photometric/spectra';
import { instrumentFor } from '../core/camera-state';
import type { ObsState, SurveyPresetId } from '../photometric/types';
import type { RendererSession } from '../session/renderer-session';

// Visible broad bands approximate photopic RGB. Avoid the ACS near-IR
// channel and the illustrative narrow-band hydrogen overlay.
export function installIdeal(o:ObsState) {
  Object.assign(o,{
    cameraPreset:'ideal_space', surveyStretch:undefined, exposureProgram:'Auto', meteringMode:'matrix', tonemapMode:undefined, look:undefined, showAtRest:undefined, spikeMode:'clean',
    bandIds:[...hardware.human_eye],
    bandWavelengthsUm:[.62662,.533175,.470887], bandLabels:['625 nm','555 nm','475 nm'],
    halphaNarrowbandWeight:0, autoExposure:false, presentMode:1, displayGainMult:1,
    stackCount:undefined, apertureDiameterM:undefined, exposureTimeSec:undefined, iso:undefined,
  });
}

/**
 * What stands in where a film is left out (gpu/losses.ts): the ideal camera, as if it had been chosen. A film takes the meter, the look and
 * the stack of the camera before it away, so without them the light of a scene meets an exposure that nobody measured.
 */
export function withoutFilm(film:ObsState):ObsState {
  const o:ObsState={...film}, s=SURVEY_PRESETS.hst_true_halpha;
  Object.assign(o,{filmDevice:undefined, surveyPreset:s.id, viewSurveyMode:'mode_a', telescopeOptics:undefined, bandPalette:undefined, surveyReplay:undefined,
    luptonQ:s.luptonQ ?? 6.2, gainEPerAdu:undefined, focalLengthM:undefined, fullWellElectrons:undefined, readNoiseElectrons:undefined, skyMagArcsec2:undefined});
  installIdeal(o);
  return o;
}

/** The same for dark matter, whose own shutter (`darkMatterExposure`) hid what the camera was set to: a fixed time chosen for something else, or none. */
export function withoutDark(dark:ObsState):ObsState {
  const o:ObsState={...dark, darkMatter:undefined, darkMatterExposure:undefined};
  if (dark.darkMatterExposure && !dark.surveyReplay && (!dark.exposureProgram || dark.exposureProgram==='M') && (!dark.filmDevice || dark.filmDevice==='telescope'))
    Object.assign(o,{exposureProgram:'Auto', autoExposure:false, exposureTimeSec:undefined, stackCount:undefined, iso:undefined});
  return o;
}

// A look develops the ideal camera's light, received by the eye's cones
// instead of red, green and blue filters.
export function installLook(o:ObsState, look:LookId) {
  installIdeal(o);
  Object.assign(o,{look, showAtRest:LOOKS[look].atRest, bandIds:[...eyeBands(LOOKS[look].hydrogen)],
    bandWavelengthsUm:EYE_WAVELENGTHS_UM, bandLabels:['Long cones','Middle cones','Short cones']});
}

export type Device = {name:string} & (
  | {film:FilmId}
  | {survey:SurveyPresetId; press?:boolean; ideal?:boolean; cinematic?:boolean; look?:LookId; dark?:boolean; view?:ObsState['viewSurveyMode']; instrument?:ObsState['cameraPreset']}
);
export const library: readonly Device[] = [
  {name:'Hubble ACS', survey:'hst_true_halpha'},
  {name:'SDSS', survey:'sdss_opt'},
  {name:'JWST NIRCam', survey:'jwst_nircam'},
  {name:'Ideal space camera', survey:'hst_true_halpha', ideal:true},
  {name:'Cinematic', survey:'hst_true_halpha', ideal:true, cinematic:true},
  ...(Object.keys(LOOKS) as LookId[]).map(look=>({name:LOOKS[look].name, survey:'hst_true_halpha', ideal:true, look} as const)),
  // The same frame with its dark matter laid under the light. The mix and range are ordinary controls.
  {name:'Dark matter', survey:'hst_true_halpha', ideal:true, dark:true},
  ...releases,
  {name:'Canon AE-1 · Portra 400', film:'portra'},
  {name:'Canon AE-1 · CineStill 800T', film:'cinestill'},
  {name:'Polaroid SX-70', film:'instant'},
  ...imaxFilms,
  {name:'IMAX digital (Alexa 65)',survey:'alexa65_rgb'},
];

type Port = 'Radiance'|'Irradiance'|'Filtered'|'Dose'|'Charge'|'Density'|'Colour'|'Encoded';
export type Stage = 'Scene'|'Propagation'|'Optics'|'Filters'|'Exposure'|'Medium'|'Processing'|'Display';
export type Tap = 'raster'|'scene'|'optics'|'calibrated'|'display'|'density';
type Binding = keyof ObsState | 'focalLength_mm' | 'bandR' | 'bandG' | 'bandB' | 'log10LambdaUm' | 'lambdaR' | 'lambdaG' | 'lambdaB' | 'widthR' | 'widthG' | 'widthB'
  | 'incidentLux' | 'imaxLens' | 'cineFrame' | 'alexaLong' | 'filmLong' | 'toggleIsolated' | 'showCriticalCaustics' | `filmDefect_${Defect}`;
export interface Part {
  id: Stage;
  source: Stage | null;
  input: Port | null;
  output: Port;
  tap: Tap;
  controls: Binding[];
  presentation?: typeof presentation;
}
export interface Graph {device:Device; nodes:Part[]}

// Single-product graphs. The source of Optics is the one switchable edge.
// Keep the inactive propagation part available for reconnecting.
export function graph(device:Device, direct=false): Graph {
  const nodes=parts('film' in device,direct,'press' in device && device.press);
  if ('film' in device && filmDevice(device.film).cine) {
    nodes.find(n=>n.id==='Optics')!.controls.unshift('imaxLens');
    nodes.find(n=>n.id==='Exposure')!.controls.push('incidentLux','cineFrame');
  } else if ('survey' in device && (device.instrument==='alexa65' || (!device.instrument && device.survey==='alexa65_rgb'))) {
    nodes.find(n=>n.id==='Exposure')!.controls.push('incidentLux','cineFrame','alexaLong','filmHandHeld');
  }
  if ('survey' in device && !device.ideal) {
    const id = device.instrument ?? (device.survey === 'custom_bands' || device.survey === 'custom_lambda'
      ? undefined : SURVEY_PRESETS[device.survey].camera);
    if (id && PHYSICAL_CAMERA_PRESETS[id].pulseResponse)
      nodes.find(n=>n.id==='Medium')!.controls.push('pulseFuv','pulseNuv');
    if (id && PHYSICAL_CAMERA_PRESETS[id].rotatingSpider)
      nodes.find(n=>n.id==='Optics')!.controls.push('rotatorDeg');
  }
  return {device,nodes};
}

function parts(film:boolean, direct=false, press=false):Part[] {
  const recorded = film ? 'Density' : 'Charge';
  const lens = film ? 'scene' : 'optics';
  const detector = film ? 'density' : 'calibrated';
  const nodes: Part[] = [];
  function add(id:Stage,input:Port|null,output:Port,tap:Tap, ...controls:Binding[]) {
    const source = id==='Optics' && direct ? 'Scene' : nodes.at(-1)?.id ?? null;
    nodes.push({id,source,input,output,tap,controls});
  }
  add('Scene',null,'Radiance','raster','enableDeepField','universeSky','farSky','firstLight','firstLightGain','firstLightToGo','firstLightMatched','firstLightSheet','firstLightLimit','firstLightPolarised','firstLightCluster','firstLightPatch','firstLightSeed','firstLightMotion','firstLightQuality','web','webRedshift','webGone','webMoment','webAge','webGrow','compactBackground','deepFieldDensity','enableForegroundStars','cirrusStrength','toggleIsolated',
    film?'filmSkyMag':'observerLocation');
  add('Propagation','Radiance','Radiance','scene','enableLensing','lensMode','einsteinRadius','lensAxisRatioQ',
    'lensCoreRadius','lensPaDeg','shearGamma','enableLensedSource','sourceScale','lensLock','sourceOffsetX',
    'sourceOffsetY','sourceRedshiftZ','showCriticalCaustics');
  if (film) {
    add('Optics','Radiance','Irradiance',lens,'unlockOptics','focalLength_mm','filmAperture','filmCrop');
    add('Filters','Irradiance','Filtered',lens);
    add('Exposure','Filtered','Dose',detector,'filmSeconds','meteringMode','filmIndex','filmTracking','filmHandHeld','filmLong','stackCount');
    add('Medium','Dose',recorded,detector,'filmLeak','filmLeakStyle','filmGrainPerExposure');
    add('Processing',recorded,'Colour','display','filmDevelopmentMin','filmTemperatureC','filmPocket','filmShield','filmPullSpeed',
      'filmAgeYears','filmStorageC','filmDoseMRPerYear','filmDust','filmHair','filmScratches',
      'filmLightPiping','filmBackingFog','filmPressureMarks','filmFrameNumber','filmSpread',...defects.map(d=>`filmDefect_${d}` as const));
    add('Display','Colour','Encoded','display','filmPresentation','filmFrameEdition');
  } else {
    add('Optics','Radiance','Irradiance',lens,'unlockOptics','zoomLens','focalLength_mm','apertureDiameterM');
    add('Filters','Irradiance','Filtered',lens,'log10LambdaUm','lambdaR','widthR','lambdaG','widthG','lambdaB','widthB','bandR','bandG','bandB');
    add('Exposure','Filtered','Dose',detector,'exposureTimeSec','gainEPerAdu','iso','meteringMode','stackCount','freezeDetectorNoise');
    add('Medium','Dose',recorded,detector,'fullWellElectrons','readNoiseElectrons');
    if (press) {
      add('Processing',recorded,'Colour','display','pressShoulder','pressDetail','pressSaturation');
      nodes.at(-1)!.presentation=presentation;
      add('Display','Colour','Encoded','display','presentMode','displayGainMult','displayGamut');
      return nodes;
    }
    add('Processing',recorded,'Colour',detector,'halphaNarrowbandWeight');
    add('Display','Colour','Encoded','display','presentMode','autoExposure',
      'whiteBalance','whiteKelvin','displayGainMult','showAtRest','tonemapMode','luptonQ','displayGamut','preferHdrDisplay');
  }
  return nodes;
}

// Both inspectors use this same ownership table. Only Scene and Propagation
// live outside the six device stages in the dock.
export const stageFor = new Map<string,Stage>();
for (const node of [...parts(true),...parts(false),...parts(false,false,true)]) {
  for (const id of node.controls) stageFor.set(id,node.id);
}

stageFor.set('imaxLens','Optics');
stageFor.set('rotatorDeg','Optics');
stageFor.set('directRadiance','Optics');
for (const id of ['drawn','drawnLines','drawnDots','drawnSketch','drawnPen','drawnSlip']) stageFor.set(id,'Display');
stageFor.set('pulseFuv','Medium');
stageFor.set('pulseNuv','Medium');
stageFor.set('incidentLux','Exposure');
stageFor.set('cineFrame','Exposure');
stageFor.set('alexaLong','Exposure');

export function currentGraph(o:ObsState):Graph {
  const stock=o.filmDevice;
  if (stock && stock!=='telescope') {
    const device=library.find(d=>'film' in d && d.film===stock);
    const alternative=imaxFilms.find(d=>d.film.slice(0,-2)===stock.slice(0,-2));
    if (alternative) return graph({...alternative,film:stock},o.directRadiance);
    return graph(device ?? {name:filmName(stock),film:stock},o.directRadiance);
  }
  const camera=instrumentFor(o);
  const survey=o.surveyPreset;
  const view=o.viewSurveyMode;
  const forced=view && view!=='mode_a';
  const cinematic=o.tonemapMode==='cinematic_asinh';
  const preset=releaseFor(o) ?? library.find(d=>'survey' in d && !d.press && d.survey===survey && !forced &&
    (d.ideal ? camera.presetId==='ideal_space' && !!d.cinematic===cinematic && !!d.dark===!!(o.darkMatter && !o.look && !cinematic) && d.look===(cinematic ? undefined : o.look) : !o.cameraPreset && !o.telescopeOptics));
  if (preset) return graph(preset,o.directRadiance);
  // Hardware with no survey recipe uses registered custom bands. Recover
  // its identity on restore, until the user edits a channel.
  const channels=hardware[camera.presetId as keyof typeof hardware];
  if (survey==='custom_bands' && channels?.every((id,i)=>id===o.bandIds[i]))
    return graph({name:camera.label,survey,instrument:camera.presetId},o.directRadiance);
  const name=survey==='custom_lambda' ? 'Custom wavelength' : survey==='custom_bands' ? 'Custom channels' :
    forced ? 'Survey view · '+camera.label : o.cameraPreset || o.telescopeOptics ? camera.label :
    SURVEY_PRESETS[survey]?.label ?? camera.label;
  return graph({name,survey,view,instrument:survey.startsWith('custom_') ? undefined : o.cameraPreset},o.directRadiance);
}

// Resolve in dependency order before mutating session state. Only the existing
// survey and film kernels own calibration, band expansion and detector defaults.
export function compile(g:Graph) {
  const spec = graph(g.device);
  const parts = new Map(g.nodes.map(n=>[n.id,n]));
  if (parts.size!==spec.nodes.length || parts.size!==g.nodes.length) throw Error('Incomplete graph');
  for (const part of spec.nodes) {
    const n=parts.get(part.id);
    if (!n || n.input!==part.input || n.output!==part.output) throw Error('Invalid '+part.id+' ports');
    const source = n.source && parts.get(n.source);
    if ((source?.output ?? null)!==n.input) throw Error('Expected '+n.input+' at '+n.id);
    if (n.source!==part.source && !(n.id==='Optics' && n.source==='Scene')) throw Error('Invalid route');
  }
  const passes:Part[]=[];
  let n=parts.get('Display');
  while (n) {
    passes.unshift(n);
    n=n.source ? parts.get(n.source) : undefined;
  }
  const direct = !passes.some(p=>p.id==='Propagation');
  const route = (o:ObsState) => {
    o.directRadiance=direct || undefined;
    if (direct) o.enableLensing=false;
  };
  function install(session:Pick<RendererSession,'camera'|'obs'|'applySurveyPreset'|'applyContinuousWavelength'|'customBands'|'setCamera'|'syncInstrument'>) {
    const o=session.obs, d=g.device;
    delete o.zoomLens;
    delete o.unlockOptics;
    delete session.camera.filmFocalMm;
    // Don't apply the Ideal disc meter to a survey with a different key.
    // Each device brings its own metering default; bodies set theirs below.
    o.autoExposure=false;
    o.meteringMode='matrix';
    if (o.tonemapMode==='cinematic_asinh') o.tonemapMode=undefined;
    for (const k of ['darkMatter','darkMatterMix','darkMatterRange','darkMatterQuantity','darkMatterPlace','darkMatterClumps','darkMatterGas','darkMatterLegend','darkMatterExposure',
      'numbers','numbersElement','numbersPhase','numbersForm','numbersMix','numbersRamp','numbersLow','numbersHigh','numbersLight','numbersLegend','numbersDetail','worldMap','sense','senseAt','senseCold','senseWarm','senseLegend','night'] as const) delete o[k];
    delete o.pressProcessing;
    delete o.look;
    delete o.showAtRest;
    delete o.surveyReplay;
    delete o.gainEPerAdu;
    delete o.filmHandHeld;
    if ('film' in d) {
      // Preserve the projected scale of a distant overview on a film
      // gate. Move along the same optical axis for either controller.
      const c=session.camera;
      const {axial,eye}=cameraFrame(c);
      const scale=cameraFocalPx(c)/Math.max(axial,1e-9);
      const distance=cameraFocalPx(filmCamera(c,d.film,1,o.filmPresentation))/scale;
      if (axial>0 && axial>8*distance) {
        const r=cameraRotationMatrix(c);
        const panGal=eye.map((x,i)=>x-axial*r[6+i]!) as typeof c.panGal;
        if (c.mode==='fly') session.setCamera({flyPos:panGal.map((x,i)=>x+distance*r[6+i]!) as typeof c.panGal});
        else session.setCamera({panGal,zoom:scale*256/(c.baseScale256*Math.min(c.width,c.height)),orbitDistance:distance});
      }
      const {lens,cine}=filmDevice(d.film);
      Object.assign(o,{filmDevice:d.film,filmAperture:lens.fRange![0],filmSeconds:automaticSeconds(d.film),
        exposureProgram:undefined,stackCount:undefined,iso:undefined,filmAutomatic:true,filmProgram:'Auto',filmIndex:undefined,meteringMode:cine?'spot':'centre',filmTracking:true,
        filmCrop:1,filmDevelopmentMin:undefined,filmTemperatureC:21,filmFrameEdition:undefined,
        filmAgeYears:undefined,filmStorageC:undefined,filmPocket:undefined,filmShield:undefined,
        filmDoseMRPerYear:undefined,filmDust:undefined,filmHair:undefined,filmScratches:undefined,
        filmLightPiping:undefined,filmBackingFog:undefined,filmPressureMarks:undefined,filmFrameNumber:undefined,
        filmPullSpeed:undefined,filmDefects:undefined,filmSpread:undefined,filmLeak:undefined,filmLeakStyle:undefined});
    } else {
      o.filmDevice=undefined;
      const previous=instrumentFor(o);
      o.viewSurveyMode=d.view ?? 'mode_a';
      o.telescopeOptics=undefined;
      if (d.survey==='custom_lambda' || d.survey==='custom_bands') {
        o.cameraPreset=d.instrument ?? previous.presetId;
        if (d.survey==='custom_lambda') session.applyContinuousWavelength(o.bandWavelengthsUm[1]);
        else {
          if (o.surveyPreset==='custom_lambda') session.customBands=[...SURVEY_PRESETS.hst_true_halpha.bandIds];
          session.applySurveyPreset(d.survey);
        }
      } else session.applySurveyPreset(d.survey);
      if (d.instrument) {
        o.cameraPreset=d.instrument;
        o.apertureDiameterM=o.focalLengthM=o.exposureTimeSec=o.stackCount=undefined;
        o.spikeMode=defaultSpikeModeForCameraPreset(d.instrument);
      }
      if (d.press) installRelease(o,d.survey);
      if ((d.instrument || d.survey==='custom_lambda' || d.survey==='custom_bands') && d.instrument!=='ideal_space') {
        o.exposureProgram='Auto';
        o.autoExposure=false;
        o.iso=undefined;
        o.surveyStretch=true;
        if (d.instrument && d.instrument in hardware) {
          session.customBands=[...hardware[d.instrument as keyof typeof hardware]];
          session.applySurveyPreset('custom_bands');
        }
      }
      if (d.ideal || d.instrument==='ideal_space') {
        const filters={bandIds:o.bandIds, bandLabels:o.bandLabels, bandWavelengthsUm:o.bandWavelengthsUm};
        if (d.look) installLook(o,d.look); else installIdeal(o);
        // A meter would lift the empty sky round a small galaxy to grey.
        if (d.dark) Object.assign(o,{darkMatter:true, darkMatterExposure:true});
        if (!d.ideal) Object.assign(o,filters);
        session.customBands=[...o.bandIds];
        if (d.cinematic) {
          o.enableDeepField=true;
          o.deepFieldDensity=0.35;
          delete o.compactBackground;
          o.stackCount=64;
          o.presentMode=1;
          o.tonemapMode='cinematic_asinh';
          session.setCamera({mode:'orbit',zoom:0.68,digitalZoom:1,panGal:[0,0,0]});
        }
      }
    }
    route(o);
    session.syncInstrument();
  }
  return {passes,route,install};
}
