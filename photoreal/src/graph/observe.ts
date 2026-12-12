import { filmDevice, trackedSeconds, type FilmId } from '../photometric/film/device';
import { defaultSpikeModeForCameraPreset } from '../photometric/camera-optics';
import { instrumentFor } from '../rosse-core/camera-state';
import type { ObsState, SurveyPresetId } from '../photometric/types';
import type { RendererSession } from '../session/renderer-session';

type Device = {name:string} & (
  | {film:FilmId}
  | {survey:SurveyPresetId; ideal?:boolean; cinematic?:boolean}
);
export const library: readonly Device[] = [
  {name:'Hubble ACS', survey:'hst_true_halpha'},
  {name:'SDSS', survey:'sdss_opt'},
  {name:'JWST NIRCam', survey:'jwst_nircam'},
  {name:'Ideal space camera', survey:'hst_true_halpha', ideal:true},
  {name:'Cinematic', survey:'hst_true_halpha', ideal:true, cinematic:true},
  {name:'Canon AE-1 · Portra 400', film:'portra'},
  {name:'Canon AE-1 · CineStill 800T', film:'cinestill'},
  {name:'Polaroid SX-70', film:'instant'},
];

type Port = 'Radiance'|'Irradiance'|'Filtered'|'Dose'|'Charge'|'Density'|'Colour'|'Encoded';
export type Stage = 'Scene'|'Propagation'|'Optics'|'Filters'|'Exposure'|'Medium'|'Processing'|'Display';
export type Tap = 'raster'|'scene'|'optics'|'calibrated'|'display'|'density';
type Binding = keyof ObsState | 'focalLength_mm' | 'bandR' | 'bandG' | 'bandB' | 'log10LambdaUm';
export interface Part {
  id: Stage;
  source: Stage | null;
  input: Port | null;
  output: Port;
  tap: Tap;
  controls: Binding[];
}
export interface Graph {device:Device; nodes:Part[]}

// Single-product graphs. The source of Optics is the one switchable edge.
// Keep the inactive propagation part available for reconnecting.
export function graph(device:Device, direct=false): Graph {
  const film = 'film' in device;
  const recorded = film ? 'Density' : 'Charge';
  const lens = film ? 'scene' : 'optics';
  const detector = film ? 'density' : 'calibrated';
  const nodes: Part[] = [];
  function add(id:Stage,input:Port|null,output:Port,tap:Tap, ...controls:Binding[]) {
    const source = id==='Optics' && direct ? 'Scene' : nodes.at(-1)?.id ?? null;
    nodes.push({id,source,input,output,tap,controls});
  }
  add('Scene',null,'Radiance','raster','enableDeepField','deepFieldDensity','cirrusStrength','filmSkyMag');
  add('Propagation','Radiance','Radiance','scene','enableLensing','lensMode','einsteinRadius','lensAxisRatioQ','enableLensedSource');
  add('Optics','Radiance','Irradiance',lens,'cameraPreset','focalLength_mm','apertureDiameterM','filmAperture','filmCrop');
  add('Filters','Irradiance','Filtered',lens,'surveyPreset','log10LambdaUm','bandR','bandG','bandB');
  add('Exposure','Filtered','Dose',detector,'filmSeconds','filmTracking','filmMeter','exposureTimeSec','stackCount');
  add('Medium','Dose',recorded,detector,'filmDevice','filmIndex','freezeDetectorNoise','ccdBleed');
  add('Processing',recorded,'Colour',film?'display':detector,'filmTemperatureC','filmDevelopmentMin','halphaNarrowbandWeight','autoExposure','displayGainMult');
  add('Display','Colour','Encoded','display','tonemapMode','luptonQ','displayGamut','preferHdrDisplay');
  return {device,nodes};
}

export function currentGraph(o:ObsState):Graph {
  const camera = instrumentFor(o);
  const stock = o.filmDevice;
  const device = stock && stock!=='telescope'
    ? library.find(d=>'film' in d && d.film===stock) ?? {name:stock,film:stock}
    : library.find(d=>'survey' in d && (camera.presetId==='ideal_space' ? d.ideal && !!d.cinematic===(o.tonemapMode==='cinematic_asinh') :
        !d.ideal && d.survey===o.surveyPreset && !o.cameraPreset))
      ?? {name:camera.label,survey:o.surveyPreset};
  return graph(device,o.directRadiance);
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
  function install(session:Pick<RendererSession,'obs'|'applySurveyPreset'|'setCamera'>) {
    const o=session.obs, d=g.device;
    if (o.tonemapMode==='cinematic_asinh') o.tonemapMode=undefined;
    if ('film' in d) {
      const {lens}=filmDevice(d.film);
      Object.assign(o,{filmDevice:d.film,filmAperture:lens.fRange![0],filmSeconds:trackedSeconds(d.film),
        filmAutomatic:false,filmProgram:undefined,filmIndex:undefined,filmMeter:undefined,filmTracking:true,
        filmCrop:1,filmDevelopmentMin:15,filmTemperatureC:21});
    } else {
      o.filmDevice=undefined;
      o.viewSurveyMode='mode_a';
      o.telescopeOptics=undefined;
      session.applySurveyPreset(d.survey);
      if (d.ideal) {
        o.cameraPreset='ideal_space';
        o.stackCount=undefined;
        o.spikeMode=defaultSpikeModeForCameraPreset(o.cameraPreset);
        if (d.cinematic) {
          o.enableDeepField=true;
          o.deepFieldDensity=0.35;
          o.apertureDiameterM=4;
          o.exposureTimeSec=3600;
          o.stackCount=64;
          o.presentMode=1;
          o.autoExposure=false;
          o.displayGainMult=1;
          o.tonemapMode='cinematic_asinh';
          session.setCamera({mode:'orbit',zoom:0.68,digitalZoom:1,panGal:[0,0,0]});
        }
      }
    }
    route(o);
  }
  return {passes,route,install};
}
