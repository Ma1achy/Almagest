import { LIT, isLit } from '../kinds/early/first-gas-view';
import { FPS, SPAN, flightWords } from '../kinds/early/flight';
import { AGES, CLOSE, youngOf } from '../kinds/early/young-view';
import { isAccepted } from '../makers/galaxy/generator';
import { SUNLIGHT, whiteFor } from '../engine/camera/graph/looks';
import { optics } from '../engine/camera/optical-zoom';
import { exposureLimits, shutter } from '../engine/camera/observe/exposure';
import { incidentStop } from '../engine/camera/imax-meter';
import { cineSeconds, lensChoices } from '../../data/devices/imax';
import { presentationSettings } from '../engine/camera/graph/press';
import { stageFor } from '../engine/camera/graph/observe';
import { USE_GALAXY_POTENTIAL, gasAndBirths } from '../makers/galaxy/physics/galaxy-model';
import { idealCamera } from '../engine/camera/observe/detector';
import { renderGrid } from '../makers/galaxy/scene/units';
import { neededLens } from '../engine/film/camera';
import { type FilmId, reciprocityWarning, filmStop, filmDevice, trackedSeconds } from '../engine/film/device';
import { leakFamilies, type LeakFamily } from '../engine/film/instant';
import { grainPerExposure, rigOf, swap } from '../engine/film/rig';
import ageing from '../../data/parts/ageing.json';
import { defects, type Defect } from '../engine/film/parameters';
import type { RendererSession } from '../session/renderer-session';
import { onTurningGround, type CameraControlMode } from '../core/camera';
import { MERGER_DEFAULT_MTIME, MERGER_MAX_MTIME } from '../makers/galaxy/sim/merger-sim';
import { RING_LAST_MYR, RING_MYR } from '../makers/galaxy/scene/displaced';
import { GROUP_MYR } from '../makers/galaxy/scene/galaxy-spec';
import { ALL_SCENARIOS, findScenario, type ScenarioFamilyId } from '../makers/galaxy/presets';
import { REGISTERED_BANDS } from '../makers/galaxy/spectra';
import { PHYSICAL_CAMERA_PRESETS, resolveCameraPresetForState } from '../engine/camera/camera-optics';
import { CENTRE_UM, DEFAULT_BAND_SIGMA } from '../makers/galaxy/physics/spectrum/passband';
import type { ChannelChoice } from '../session/renderer-session';
import { linesOf } from '../engine/drawn/ribbon';
import { regimeLabelForWavelength } from '../session/defaults';
import { viewpoints } from './viewpoints';
import { CHANGES_DISC, keepPlaces } from '../makers/galaxy/physics/gas/place-disc';
import { ELEMENT_NAMES, NUMBERS, NUMBER_ELEMENTS } from '../engine/camera/observe/numbers';

export type Value = string | number | boolean;
type Scope = 'params' | 'obs' | 'camera' | 'debug';
type Range = [number, number, number];
interface Settings {
  unit?: string;
  range?: Range;
  deviceOptions?: () => string[];
  deviceRange?: () => Range;
  options?: Record<string, Value>;
  groups?: Record<string, string>;
  help?: string;
  group?: string;
  segmented?: boolean;
  logarithmic?: boolean;
  openRange?: () => boolean;
  wide?: boolean;
  visibleWhen?: () => boolean;
  lockedWhen?: () => boolean;
  // Offer the prerequisite in search instead of an inoperative input.
  requires?: string;
  transient?: boolean;
  tier?: 'basic' | 'advanced';
  kind?: 'physical' | 'artistic' | 'diagnostic';
  read?: () => Value;
  /** False while the scene does not set it itself: its value then follows from others, and is no change of its own. */
  given?: () => boolean;
  write?: (value: Value) => void;
  // Only for values that live outside the v4 scene objects.
  restore?: (value: Value) => void;
  action?: () => void;
  caption?: () => string;
  optionLabel?: (value: Value) => string | undefined;
}
export interface Control extends Settings {
  id: string;
  label: string;
  section: string;
  tab: string;
  scope?: Scope;
}

const families: Record<ScenarioFamilyId, string> = {
  galaxies: 'Galaxies',
  mergers: 'Galaxy mergers',
  lenses: 'Gravitational lenses',
  layered: 'Multi-plane scenes',
  stars_artefacts: 'Stars & detector effects',
  creative: 'Peculiar galaxies',
  tng50_benchmarks: 'IllustrisTNG references',
  gz2_archetypes: 'Galaxy Zoo morphologies',
};
export function createSchema(session: RendererSession, actions: {
  applyPreset(id: string): void;
  runSurprise(): void;
  togglePointerLock(): void;
  switchCameraMode(mode: CameraControlMode): void;
}) {
  const {params, obs, camera, debug} = session;
  const controls: Control[] = [];
  let tab = 'galaxy';
  let section = 'Scene';
  let defaults: Settings = {};
  function add(id: string, label: string, settings: Settings, scope?: Scope) {
    const owner = tab==='observation' ? stageFor.get(id) : section;
    if (!owner) throw Error('Missing observation stage for '+id);
    controls.push({id, label, section:owner, tab, scope, tier:'basic', kind:'physical', ...defaults, ...settings});
  }
  function bind<S extends Scope>(scope: S) {
    return (id: keyof RendererSession[S] & string, label: string, settings: Settings = {}) => {
      const target = session[scope];
      add(id, label, {
        read: () => target[id] as Value,
        write: value => {
          if (id === 'pitchDeg' && USE_GALAXY_POTENTIAL) {
            session.setParams({pitchDeg: Number(value)});
            return;
          }
          if (scope === 'params' && CHANGES_DISC.includes(id)) keepPlaces(params);
          Reflect.set(target, id, value);
          if (scope === 'params') {
            if (id === 'arms' && Number(value) > 6) params.unrestricted = true;
            if (settings.range) session.markScrubDirty();
            else session.markModelDirty();
          }
        },
        ...settings,
      }, scope);
    };
  }
  const p = bind('params'), o = bind('obs'), c = bind('camera'), d = bind('debug');
  const advanced = {tier: 'advanced'} as const;
  const fraction: Range = [0, 1, .02];
  const degrees = '°';
  const scale = 'disc scale lengths (h_R)';
  add('scenarioId', 'Preset', {
    wide: true, read: () => session.activeScenario.id,
    options: Object.fromEntries(ALL_SCENARIOS.map(s => [s.label, s.id])),
    groups: Object.fromEntries(ALL_SCENARIOS.map(s => [s.id, families[s.family]])),
    write: id => actions.applyPreset(String(id)),
    restore: id => { session.activeScenario = findScenario(String(id)); },
  });
  add('surprise', 'Random galaxy', {action: actions.runSurprise});
  o('distanceMpc', 'Luminosity distance', {range: [15, 16000, 1], logarithmic:true, unit: 'Mpc',
    write: value => session.setObs({distanceMpc:Number(value)}), help:'Entering a local distance sets redshift to zero.'});
  o('redshiftZ', 'Redshift', {range: [0, 2, .001], write:value => session.setObs({redshiftZ:Number(value)}),
    help: 'Positive redshift sets luminosity and angular distances using Planck18.'});
  p('seed', 'Scene seed', {...advanced, range: [1, 999999, 1]});
  add('reroll', 'New seed', {...advanced, action: () => {
    params.seed = ((params.seed * 1664525 + 1013904223) >>> 0) % 100000 || 1;
    session.markModelDirty();
  }});

  section = 'Stars & populations';
  p('intrinsicLum1e6LsunR', 'Starlight', {...advanced, range: [30, 300000, 1], logarithmic: true, unit: 'million suns', visibleWhen: () => params.intrinsicLum1e6LsunR > 0});
  section = 'Dust & gas';
  p('gasFraction', 'Gas', {...advanced, range: [0, .9, .01], read: () => params.gasFraction ?? gasAndBirths(params).gas, given: () => params.gasFraction !== undefined, visibleWhen: () => params.intrinsicLum1e6LsunR > 0});
  section = 'Structure';
  p('bulge', 'Bulge fraction', {range: [0, 1, .01]});
  p('arms', 'Spiral arms', {range: [0, 24, 1]});
  p('winding', 'Spiral winding', {options: {'Anticlockwise': 1, Clockwise: -1}, help: 'S-wise (+1) or Z-wise (−1).'});
  p('pitchDeg', 'Pitch angle', {range: [5, 52, .5], unit: degrees, help: 'Larger angles open the spiral arms.'});
  p('armStrength', 'Arm contrast', {range: fraction});
  p('bar', 'Bar strength', {range: fraction});
  defaults = advanced;
  p('bulgeSize', 'Bulge radius', {range: [.06, 1.4, .02], help: 'Half-light radius R_e in ' + scale + '.'});
  p('bulgeFlat', 'Bulge axis ratio', {range: [.25, 1, .01], help: 'Ratio of short to long axis, q.'});
  p('prolate', 'Elongated bulge', {help: 'Prolate spheroid, as in E6/E7 ellipticals.'});
  p('sersicN', 'Light concentration', {range: [.7, 8, .05], help: 'Sérsic index n of the multi-Gaussian expansion (MGE).'});
  p('boxyA4', 'Contour shape', {range: [-.06, .08, .005], help: 'Negative a4 gives boxy contours. Positive values give disc-like contours.'});
  p('isophoteTwistDeg', 'Contour twist', {range: [-45, 45, 1], unit: degrees, help: 'Rotation of equal-brightness contours with radius.'});
  p('thick', 'Disc thickness', {range: [.04, .35, .01], help: 'Vertical scale height h_z.'});
  p('flocc', 'Arm patchiness', {range: fraction, help: 'Breaks continuous arms into shorter segments (flocculence).'});
  p('barLen', 'Bar half-length', {range: [.3, 2.2, .05], help: 'From the centre to the tip in ' + scale + '.'});

  section = 'Stars & populations';
  defaults = {};
  p('enableDiffuseStellar', 'Diffuse stellar light');
  p('enableStarClusters', 'Star clusters');
  p('enableCameraStars', 'Resolved stars');

  section = 'Dust & gas';
  p('enableFractalDust', 'Dust structure');
  p('enableHiiNebulae', 'Emission nebulae');
  p('smallNebulae', 'Remnants and small nebulae');
  p('jets', 'Jets of young stars', {range: [0, 32, 1], read: () => params.jets ?? 0, help: 'Solved flows, each in one of the young clusters.'});
  p('craftedGas', 'Crafted pillars and globules', {help: 'Adds shaped dark pieces to the star-forming regions. Off, they show only what the dust itself gives.'});
  p('regionHistory', 'Regions remember their past', {help: 'Past starlight, supernovae, venting and outside pressure shape each region. Off, only the light of today does.'});
  p('liveEddies', 'Eddies by speed and density', {help: 'Dense walls, which the light crosses slowly, are torn further than thin sides.'});
  p('gatheredClouds', 'Clouds gathered from the disc', {help: 'Star-forming clouds are drawn together from the gas around them. Off, smooth clouds are added instead.'});
  o('enableDust', 'Dust extinction');
  o('dustShafts', 'Shafts of light in the dust', {range: [0, 32, 1], read: () => obs.dustShafts ?? 0, help: 'The brightest star-forming regions, this many, light the dust round them past the dust in between. Bounds the cost; 0 is off.'});
  p('softHaloEdge', 'Thin dust fades out', {help: 'The thin dust around the disc fades towards its outer edge. Off, it ends at a sharp rim.'});
  p('dust', 'Dust optical depth', {range: [0, 1.6, .02]});
  p('knots', 'Star formation', {range: fraction});
  defaults = advanced;
  o('volumetricScattering', 'Scattered light', {range: [0, 2.5, .02]});
  o('godRayStrength', 'Light shafts', {range: [0, 2.5, .02], kind: 'artistic'});
  o('multiScatterBoost', 'Cloud glow', {range: [.2, 1.6, .02], kind: 'artistic', help: 'Boosts light scattered more than once.'});

  section = 'Merger';
  defaults = {};
  p('mergerActive', 'Galaxy merger');
  defaults = {visibleWhen: () => !!params.mergerActive, requires: 'mergerActive'};
  p('mType2', 'Partner', {options: {'Match primary': '', Spiral: 'spiral', Elliptical: 'elliptical', Lenticular: 'lenticular'},
    read: () => params.mType2 ?? '', write: value => {
      session.setParams({mType2: (value || undefined) as typeof params.mType2});
    }});
  p('mergerMassRatio', 'Mass ratio', {range: [.1, 1, .05], help: 'Partner mass divided by primary mass.'});
  p('mPeri', 'Pericentre', {range: [.5, 2.5, .05], help: 'Closest approach in ' + scale + '.'});
  p('mTilt', 'Orbital tilt', {range: [0, 90, 1], unit: degrees});
  const timeline = () => session.hasTimeline() && (!!params.mergerActive || !!obs.enableLensedSource);
  p('mTime', 'Time', {range: [0, MERGER_MAX_MTIME, .05], help: 'Simulation time. Reset returns to the preset encounter stage.',
    visibleWhen: timeline, write: value => {
      session.timelinePlaying = false;
      params.mTime = Number(value);
      session.markScrubDirty();
    }});
  const plays = () => timeline() || session.hasTimeline() && !obs.enableLensedSource;
  add('play', 'Play', {visibleWhen: plays, caption: () => session.timelinePlaying ? 'Pause' : 'Play',
    action: () => { session.timelinePlaying = !session.timelinePlaying; }});
  add('resetTime', 'Reset', {visibleWhen: timeline, action: () => {
    session.timelinePlaying = false;
    session.setParams({mTime: MERGER_DEFAULT_MTIME});
  }});

  const group = () => (params.groupMembers ?? 0) >= 3;
  p('groupMembers', 'Group', {visibleWhen: () => !params.mergerActive, options: {None: 0, 'Three galaxies': 3, 'Four galaxies': 4},
    read: () => params.groupMembers ?? 0, write: value => { session.setParams({groupMembers: Number(value)}); },
    help: 'Several galaxies under gravity. The seed sets their orbits.'});
  p('groupTimeMyr', 'Group age', {range: [0, 3000, 10], unit: 'Myr', visibleWhen: group, read: () => params.groupTimeMyr ?? GROUP_MYR});

  section = 'Features';
  defaults = {group: 'Nucleus & jets', range: fraction};
  p('agnStrength', 'Active nucleus', {help: 'Brightness of the active galactic nucleus (AGN) and its twin cones.'});
  p('jetStrength', 'Radio jet', {help: 'Jet from the central black hole, modelled on M87.'});
  p('quenchRadius', 'Quenching radius', {range: [0, 2.6, .05], help: 'Region where nuclear activity suppresses star formation.'});
  p('bpPseudobulge', 'X-shaped bar', {help: 'Buckling of the inner bar into a box or peanut shape.'});
  defaults.group = 'Rings';
  p('ring', 'Resonance rings', {help: 'Inner and outer R1/R2 rings at orbital resonances.'});
  p('polarRing', 'Polar ring');
  p('collisionalRing', 'Collision ring', {help: 'Expanding ring like the Cartwheel galaxy.'});
  p('encounterMyr', 'Ring age', {range: [0, RING_LAST_MYR, 5], unit: 'Myr', help: 'Time since a galaxy went through the disc.',
    visibleWhen: () => (params.collisionalRing ?? 0) > 0, read: () => params.encounterMyr ?? RING_MYR});
  defaults.group = 'Streams, shells & satellites';
  p('streamStrength', 'Tidal streams', {help: 'Streams of stripped stars with Küpper overdensities.'});
  p('tidalShells', 'Shells');
  p('shellTime', 'Shell age', {range: [20, 140, 1], help: 'Time since infall, t_shell.'});
  p('companions', 'Dwarf satellites', {range: [0, 1, .05]});
  p('gcSwarm', 'Globular clusters');
  defaults.group = 'Environment';
  p('uneven', 'Uneven disc', {range: [0, 2, .05], read: () => params.uneven ?? 0,
    help: 'Arms of their own strength, width and pitch, gaps and forks, a lopsided or warped disc. 1 is like measured galaxies.'});
  p('warpStrength', 'Disc warp', {range: [0, 1.2, .02]});
  p('ramPressure', 'Ram pressure', {help: 'Strips gas into a tail as in jellyfish galaxies.'});

  tab = 'observation';
  defaults = {};
  const onFilm = () => !!obs.filmDevice && obs.filmDevice !== 'telescope';
  const device = () => filmDevice(obs.filmDevice as FilmId);
  const instant = () => onFilm() && device().reflection;
  const automatic = () => obs.filmAutomatic ?? true;
  // In space nothing turns under the camera.
  const turning = () => onTurningGround(camera);
  const steady = () => !!obs.filmTracking || !turning();
  const priority = () => obs.filmProgram ?? (instant() ? 'Auto' : 'Tv');
  defaults = {visibleWhen:onFilm};
  o('filmIndex','Exposure index',{visibleWhen:()=>onFilm() && automatic(), range:[6,12800,1],help:'Meter sensitivity only. Film speed stays fixed.',
    read:()=>obs.filmIndex ?? (obs.filmDevice && obs.filmDevice!=='telescope' ? filmDevice(obs.filmDevice).stock.params.iso : 100)});
  const imax = () => onFilm() && filmDevice(obs.filmDevice as FilmId).cine;
  const lensOf = () => rigOf(obs.filmDevice as FilmId).lens;
  const alexa = () => !onFilm() && instrument().presetId==='alexa65';
  add('imaxLens','IMAX lens',{options:lensChoices,visibleWhen:imax,
    read:()=>imax() ? String(filmDevice(obs.filmDevice as FilmId).lens.focalMm) : '50',write:value=>{
      const id=swap(rigOf(obs.filmDevice as FilmId),'lens','imax'+value).id;
      obs.filmDevice=id;
      camera.filmFocalMm=neededLens(camera,id,obs.filmPresentation);
      obs.filmAperture=filmDevice(id).lens.fRange![0];
    }});
  add('incidentLux','Incident meter',{range:[1,100000,.1],logarithmic:true,unit:'lx',
    visibleWhen:()=>alexa() || (imax() && !automatic()),
    help:'Enter measured incident light to set the iris at 24 fps, 180°. Shows the equivalent reading at the current stop.',
    read:()=>{
      const film=imax() ? filmDevice(obs.filmDevice as FilmId) : null;
      const f=film ? obs.filmAperture??2.8 : .05/(obs.apertureDiameterM??.05/2.8);
      return 250*f*f/(cineSeconds*(film?.stock.params.iso??800)*.85);
    },write:value=>{
      if (imax()) {
        const {lens,stock}=filmDevice(obs.filmDevice as FilmId);
        obs.filmAperture=incidentStop(Number(value),stock.params.iso,lens.transmission!,lens.fRange![0]!,lens.fRange![1]!);
        obs.filmSeconds=cineSeconds;
        obs.filmTracking=false;
      } else {
        obs.exposureProgram='M';
        obs.iso=800;
        obs.apertureDiameterM=.05/incidentStop(Number(value),800,.85,2.8,22);
        obs.exposureTimeSec=cineSeconds;
        obs.stackCount=1;
      }
    }});
  add('cineFrame','24 fps · 180° shutter',{visibleWhen:()=>imax() || alexa(),action:()=>{
    if (imax()) Object.assign(obs,{filmSeconds:cineSeconds,filmTracking:false,filmAutomatic:false});
    else Object.assign(obs,{exposureProgram:'M',iso:800,exposureTimeSec:cineSeconds,stackCount:1});
  }});
  add('alexaLong','Try a tracked stack',{visibleWhen:alexa,caption:()=>turning() ? 'Try a tracked stack' : 'Try a long stack',action:()=>{
    Object.assign(obs,{exposureProgram:'M',iso:800,exposureTimeSec:cineSeconds,stackCount:1440,apertureDiameterM:undefined});
  },help:'30 s total at 24 fps with a 180° shutter, aligned on a tracking mount.'});
  o('filmAperture','Aperture',{range:[1.8,22,.1],logarithmic:true,openRange:()=>!!obs.unlockOptics,
    deviceRange:()=>{
      const f=filmDevice(onFilm()?obs.filmDevice as FilmId:'portra').lens.fRange!;
      return obs.unlockOptics ? [.5,1024,.01] : [f[0]!,f[1]!,.1];
    },write:value=>{
      if (!obs.filmDevice || obs.filmDevice==='telescope') return;
      const [lo,hi]=filmDevice(obs.filmDevice).lens.fRange!;
      obs.filmAperture=obs.unlockOptics ? Number(value) : filmStop(filmDevice(obs.filmDevice).lens,Math.min(hi!,Math.max(lo!,Number(value))));
    },unit:'f-number',read:()=>obs.filmAperture ?? 1.8,
    visibleWhen:()=>onFilm() && !obs.surveyReplay && (obs.unlockOptics || (!instant() && lensOf() !== 'prime1000')) && (!automatic() || priority()==='Av'),help:'Used in manual mode or outside the meter range.'});
  o('filmSeconds','Shutter time',{range:[.001,360000,.001],logarithmic:true,unit:'s',
    deviceRange:()=>{
      const {body}=filmDevice(onFilm()?obs.filmDevice as FilmId:'portra');
      return [body.shutterS![0]!,body.bulb || steady() ? 360000 : body.shutterS![1]!,.001];
    },
    write:value=>{
      if (!obs.filmDevice || obs.filmDevice==='telescope') return;
      const {body}=filmDevice(obs.filmDevice);
      obs.filmSeconds=Math.max(body.shutterS![0]!,Math.min(Number(value),body.bulb || steady() ? 360000 : body.shutterS![1]!));
    },visibleWhen:()=>onFilm() && !obs.surveyReplay && (!automatic() || priority()==='Tv'),read:()=>obs.filmSeconds ?? 1/60,
    caption:()=> (obs.filmDevice && obs.filmDevice!=='telescope' &&
      reciprocityWarning(filmDevice(obs.filmDevice).stock,obs.filmSeconds ?? 1/60)) ||
      (automatic() ? session.renderer.filmReading ?? 'Metering…' :
      instant() ? 'Modified SX-70 · f/8' : lensOf() === 'prime1000' ? 'Prime focus · f/10' : (obs.filmSeconds ?? 0)>2 ? 'Bulb' : 'Seconds')});
  o('filmTracking','Track the stars',{visibleWhen:()=>onFilm() && turning(),lockedWhen:()=>!!obs.surveyReplay,read:()=>obs.filmTracking ?? false,
    help:'Compensates for Earth’s rotation. Without tracking, stars drift at 15 arcseconds per second at the equator.'});
  o('filmHandHeld','Hand-held',{visibleWhen:()=>alexa() ? !!obs.exposureProgram && obs.exposureProgram!=='M' : onFilm() && automatic(),read:()=>!!obs.filmHandHeld,
    help:'Keeps to the shutter times of the body. Otherwise the camera stands on a tripod: B in the dark, a grey filter in glaring light.'});
  add('filmLong','Try a tracked exposure',{action:()=>{
    delete obs.surveyReplay;
    obs.filmTracking = true;
    obs.filmAutomatic = false;
    if (obs.filmDevice && obs.filmDevice !== 'telescope') obs.filmAperture = filmDevice(obs.filmDevice).lens.fRange![0];
    if (obs.filmDevice && obs.filmDevice !== 'telescope') obs.filmSeconds = trackedSeconds(obs.filmDevice);
  },caption:()=> (turning() ? 'Try a tracked exposure' : 'Try a long exposure') + (instant() ? ' · modified' : ''),
    help:'Estimated dark-sky exposures. The SX-70 needs a modified shutter.'});
  const leakNames: Record<LeakFamily,string> = {
    door_seal:'Door seal', advance:'Advance side', end_of_roll:'Roll end', red_window:'Red window',
    toy:'Toy camera', bellows:'Bellows pinhole', ejection:'Pre-ejection fog', xray:'X-ray fog', expired:'Expiry fog',
  };
  const leakStrength = () => obs.filmLeak ?? (device().body.leak ? 1 : 0);
  o('filmLeak','Light leak',{range:[0,10,.1],unit:'×',read:leakStrength,
    caption:()=> leakStrength() === 0 ? 'Sealed body' : 'Set to 0 to seal the body.'});
  o('filmLeakStyle','Leak style',{options:Object.fromEntries(leakFamilies.map(key=>[leakNames[key],key])),
    read:()=>obs.filmLeakStyle ?? device().body.leak?.family ?? 'door_seal'});
  o('filmGrainPerExposure','New grain per exposure',{read:()=>onFilm() && grainPerExposure(obs.filmDevice as FilmId,obs.filmGrainPerExposure),
    help:'Enable for sequences. Leave off for fixed grain in a still. Frozen detector noise keeps the seed fixed.'});
  // A recovered peel-apart negative has reagent and rollers too. Only
  // the reflection print uses the positive dye-transfer clock.
  const pack = () => onFilm() && !!device().stock.instant;
  o('filmTemperatureC','Development temperature',{visibleWhen:pack,range:[5,35,1],unit:'°C',
    read:()=>obs.filmTemperatureC ?? 21,help:'Cold prints develop slower, bluer and flatter; hot prints warmer.'});
  // The slider's end is a fully developed print (or, peel-apart, the nominal pull).
  const settled = 120;
  o('filmDevelopmentMin','Time since ejection',{visibleWhen:instant,range:[0,settled,1/60],unit:'min',
    read:()=>obs.filmDevelopmentMin ?? (device().stock.instant?.pullS ?? settled*60)/60,
    write:value=>{obs.filmDevelopmentMin=Number(value)>=settled ? undefined : Number(value);},
    help:'Time-Zero takes about 3 min, B&W 5–10 min, modern colour 10–15 min, early Impossible far longer; the end of the slider is fully developed. Peel-apart: time before peeling (default the maker\'s time).'});
  const peel = () => pack() && device().stock.instant?.pullS !== undefined;
  o('filmPullSpeed','Pull speed',{visibleWhen:peel,range:[.25,4,.05],unit:'×',read:()=>obs.filmPullSpeed ?? 1,
    help:'Relative to a steady pull. Jerky, fast or slow pulls streak and skip the reagent.'});
  o('filmShield','Shield on ejection',{visibleWhen:()=>instant() && !peel(),range:[0,1,.05],read:()=>obs.filmShield ?? 0,
    help:'0 ejects into the scene light, which lightly fogs new Polaroid film; 1 is a frog tongue or dark box.'});
  o('filmPocket','Develop in a pocket',{visibleWhen:pack,read:()=>obs.filmPocket ?? false,
    help:'Old cold-weather advice: keep the print against your body (about 30 °C) while it develops.'});
  o('filmAgeYears','Years past expiry',{visibleWhen:onFilm,range:[0,40,.5],unit:'yr',read:()=>obs.filmAgeYears ?? 0,
    help:'Age adds fog and reduces speed and contrast. Instant packs can also dry out.'});
  o('filmStorageC','Storage temperature',{visibleWhen:()=>onFilm() && (obs.filmAgeYears ?? 0)>0,range:[-20,45,1],unit:'°C',
    read:()=>obs.filmStorageC ?? ageing.defaultStorageC,help:'Warmer storage accelerates chemical ageing. Cooling does not stop radiation fog.'});
  const roll = () => onFilm() && !device().stock.instant;
  o('filmDoseMRPerYear','Radiation dose',{visibleWhen:()=>roll() && (obs.filmAgeYears ?? 0)>0,
    range:[0,400,1],unit:'mR/yr',read:()=>obs.filmDoseMRPerYear ?? ageing.radiation.doseMRPerYear});
  for (const [key,label] of [
    ['filmDust','Dust'],['filmHair','Hair'],['filmScratches','Scratches'],['filmLightPiping','Light piping'],
    ['filmBackingFog','Backing paper fog'],['filmPressureMarks','Pressure marks'],
  ] as const) o(key,label,{visibleWhen:roll,range:[0,1,.05],read:()=>obs[key] ?? 0});
  o('filmFrameNumber','Frame on roll',{visibleWhen:roll,range:[0,36,1],read:()=>obs.filmFrameNumber ?? 0,
    help:'Frames 1–3 can fog during daylight loading. Set 0 to omit leader fog.'});
  o('filmSpread','Spread defects',{visibleWhen:pack,range:[0,3,.05],unit:'×',read:()=>obs.filmSpread ?? 1,
    help:'All pod-spread defects together. 0 is a perfect spread.'});
  const defectLabels: Record<Defect,[string,string]> = {
    roller:['Roller dirt','A speck on a roller repeats down the print at the roller circumference.'],
    gaps:['Chemistry gaps','Untouched patches at the trailing edge and corners.'],
    pressure:['Pressure lines','Bands across the spread where the roller gap changed.'],
    blob:['Reagent blob','Excess reagent bunched at the trailing edge.'],
    streak:['Spread streaks','Streaks along the spread from an uneven roller gap.'],
    bubbles:['Bubbles','Unspread discs.'],
    crystals:['Crystals','Crystalline blotches of poor transfer.'],
    mottle:['Mottle','Uneven, blotchy transfer as the reagent dries.'],
  };
  for (const d of defects) add('filmDefect_'+d,defectLabels[d][0],{visibleWhen:pack,range:[0,4,.05],unit:'×',
    read:()=>obs.filmDefects?.[d] ?? 1,write:value=>{obs.filmDefects={...obs.filmDefects,[d]:Number(value)};},
    help:defectLabels[d][1]});
  const editions = () => Object.keys(device().stock.print?.frames ?? {});
  o('filmPresentation','Presentation',{visibleWhen:()=>pack() && !!device().stock.print,
    options:{Image:'image',Print:'print','Print on table':'table'},read:()=>obs.filmPresentation ?? 'image'});
  o('filmFrameEdition','Frame edition',{deviceOptions:editions,
    visibleWhen:()=>pack() && (obs.filmPresentation ?? 'image') !== 'image' && editions().length > 1,
    read:()=>obs.filmFrameEdition ?? editions()[0]!});
  tab = 'galaxy';
  section = 'Sky';
  o('filmSkyMag','Sky brightness',{visibleWhen:()=>onFilm() && onTurningGround(camera),help:'Higher magnitudes give a darker sky.',range:[16,26,.1],unit:'mag/arcsec²',read:()=>obs.filmSkyMag ?? 21.8});
  tab = 'observation';
  o('filmCrop','Film crop',{range:[1,6,.1],unit:'×',read:()=>obs.filmCrop ?? 1,
    help:'Maps the current composition to a smaller central area of the film.'});
  const telescopeStart = controls.length;
  defaults = {};
  add('log10LambdaUm', 'Wavelength', {
    visibleWhen: () => obs.surveyPreset === 'custom_lambda', logarithmic: true, unit: 'µm', range: [1e-18, 1e12, 1e-20],
    read: () => obs.bandWavelengthsUm[1], write: v => session.applyContinuousWavelength(Number(v)),
    caption: () => regimeLabelForWavelength(obs.bandWavelengthsUm[1]),
    help: 'Centre wavelength on a logarithmic scale. Enter the value in micrometres.',
  });
  const bands = Object.fromEntries(REGISTERED_BANDS.map(b => [b.id + ' (' + b.effectiveWavelengthUm.toFixed(2) + ' µm)', b.id]));
  ['Red', 'Green', 'Blue'].forEach((name, i) => {
    add('band' + name[0], name + ' channel', {options: bands, visibleWhen:()=>obs.surveyPreset!=='custom_lambda', help:'Changing a band creates a custom filter set.',
      read: () => session.customBands[i]!, write: value => {
        obs.cameraPreset=instrument().presetId;
        obs.viewSurveyMode='mode_a';
        session.customBands[i] = String(value);
        session.applySurveyPreset('custom_bands');
      }});
    // Any centre and width per channel, in any mix.
    const channel = (patch: Partial<ChannelChoice>) => session.observeBands([0, 1, 2].map((k) => ({
      um: obs.bandWavelengthsUm[k]!, width: obs.bandWidths?.[k] ?? null, ...(k === i ? patch : {}),
    })) as [ChannelChoice, ChannelChoice, ChannelChoice]);
    add('lambda' + name[0], name + ' centre', {visibleWhen: () => obs.surveyPreset === 'custom_lambda', logarithmic: true, unit: 'µm', range: [1e-18, 1e12, 1e-20],
      read: () => obs.bandWavelengthsUm[i]!, write: v => channel({um: Math.min(Math.max(Number(v), CENTRE_UM[0]), CENTRE_UM[1])}),
      caption: () => regimeLabelForWavelength(obs.bandWavelengthsUm[i]!), help: 'Centre wavelength of the ' + name.toLowerCase() + ' channel alone.'});
    add('width' + name[0], name + ' width', {visibleWhen: () => obs.surveyPreset === 'custom_lambda', logarithmic: true, unit: 'e-folds', range: [.001, 4, .001],
      read: () => obs.bandWidths?.[i] ?? DEFAULT_BAND_SIGMA * 2.355, write: v => channel({width: Number(v)}),
      help: 'Top-hat width in ln(wavelength). Until it is set the filter is a 14 % Gaussian.'});
  });

  const instrument = () => PHYSICAL_CAMERA_PRESETS[resolveCameraPresetForState(
    obs.cameraPreset, obs.viewSurveyMode, obs.surveyPreset, undefined, obs.telescopeOptics)];
  const effectiveInstrument = () => {
    const cam = instrument();
    return cam.presetId === 'ideal_space' ? idealCamera(cam, obs, renderGrid(params,camera,obs).pixelScaleArcsec,camera.focalLength_mm) : cam;
  };
  const limits=()=>exposureLimits(instrument());
  for (const [id,response] of Object.entries(PHYSICAL_CAMERA_PRESETS.galex_uv.pulseResponse!)) {
    const key = response.control;
    o(key, id.split('.')[1]!.toUpperCase()+' pulse height', {
      options:{'Survey average':0,...Object.fromEntries(response.widths.map((w,i)=>[String(response.first+i)+' bins · '+w+'″',response.first+i]))},
      visibleWhen:()=>!!instrument().pulseResponse, read:()=>obs[key] ?? 0,
      help:'Local detector gain from a pulse-height map. Low-gain regions typically have a broader PSF. One patch per view.'});
  }
  o('rotatorDeg', 'Camera rotator', {range: [-180,180,.1], unit:'°',
    visibleWhen:()=>!!instrument().rotatingSpider, read:()=>obs.rotatorDeg ?? 0,
    help:'Mechanical angle for one visit. Positive rotation turns diffraction spikes clockwise in pupil coordinates.'});
  o('apertureDiameterM', 'Aperture', {range: [.002, 2000, .0001], logarithmic:true, unit: 'm',
    openRange:()=>!!obs.unlockOptics,
    deviceRange:()=>obs.unlockOptics ? [.00001,1e9,.00001] : limits().eye ? [.002,.007,.0001] : alexa() ? [.05/22,.05/2.8,.00001] : [.00001,2000,.00001],
    write:value=>{obs.apertureDiameterM=obs.unlockOptics ? Number(value) : limits().eye ? Math.max(.002,Math.min(.007,Number(value))) : alexa() ? Math.max(.05/22,Math.min(.05/2.8,Number(value))) : Number(value);},
    lockedWhen:()=>!obs.unlockOptics && (!limits().programmable && !limits().eye || !obs.exposureProgram || !['M','Av'].includes(obs.exposureProgram)),
    help: 'The entrance pupil is fixed on survey cameras. Use M or Av on Ideal or ALEXA to change it.',
    read: () => obs.apertureDiameterM ?? effectiveInstrument().apertureDiameterM});
  o('exposureTimeSec', 'Shutter time', {range: [.001, 3600, .001], logarithmic: true, unit: 's',
    visibleWhen:()=>!!obs.exposureProgram && ['M','Tv'].includes(obs.exposureProgram),
    deviceRange:()=>[limits().min,shutter(instrument(),limits().max),limits().frame],
    write:value=>{obs.exposureTimeSec=shutter(instrument(),Number(value));},
    caption:()=>limits().min+'–'+shutter(instrument(),limits().max)+' s per frame',
    help: 'Seconds per exposure in each band.',
    read: () => obs.exposureTimeSec ?? effectiveInstrument().exposureTimeSec});
  // ACS Instrument Handbook §7.6. Gain 2 is the calibrated setting.
  o('gainEPerAdu','Gain',{unit:'e⁻/ADU',visibleWhen:()=>!onFilm() && !!instrument().selectableGain && obs.exposureProgram==='M',
    options:{'0.5':.5,'1':1,'1.4':1.4,'2 (calibrated)':2},read:()=>obs.gainEPerAdu ?? 2});
  o('iso','ISO',{range:[100,102400,1],deviceRange:()=>alexa()?[200,3200,1]:[100,102400,1], logarithmic:true,read:()=>obs.iso??(alexa()?800:100),
    visibleWhen:()=>limits().programmable && !!obs.exposureProgram && obs.exposureProgram!=='Auto'});
  o('stackCount', 'Stacked exposures', {range: [1, 4096, 1], logarithmic:true, help:'Combine repeated exposures to reduce noise.', visibleWhen:()=>onFilm() ? !automatic() && !obs.surveyReplay : !!obs.exposureProgram && obs.exposureProgram!=='Auto' && !limits().eye,
    read: () => obs.stackCount ?? (onFilm() ? 1 : effectiveInstrument().stackCount)});
  tab = 'galaxy';
  section = 'Sky';
  o('observerLocation', 'Observer location', {help:'Set the observing site or use the instrument default.',options: {
    'From instrument': 'auto', 'At Earth or L2': 'earth', 'In situ': 'in_situ',
  }});
  tab = 'observation';
  o('freezeDetectorNoise', 'Hold noise sample', {help:'Reuse the same noise pattern while adjusting the image.'});
  const electronic = () => !['ideal','mcp'].includes(instrument().detectorType);
  o('fullWellElectrons','Pixel capacity',{visibleWhen:electronic,range:[100,10000000,1],logarithmic:true,unit:'e⁻',
    read:()=>obs.fullWellElectrons ?? instrument().fullWellElectrons,help:'Charge a pixel can hold before clipping.'});
  o('readNoiseElectrons','Read noise',{visibleWhen:electronic,range:[0,500,.1],unit:'e⁻',
    read:()=>obs.readNoiseElectrons ?? instrument().readNoiseElectrons,help:'RMS noise added each time the sensor is read.'});

  defaults = {kind: 'artistic'};
  const finished = () => obs.presentMode === 1;
  const stretched = () => finished() && !presentationSettings(obs);
  o('presentMode', 'Output', {options:{'Finished image':1,'Linear foreground':0,'Linear scene':2},
    help:'Linear views bypass the display stretch.'});
  o('drawn', 'Drawn by hand', {visibleWhen: finished, options: {Off: 'off', Ink: 'ink', Chalkboard: 'chalk', 'Sepia plate': 'observer', 'White ink': 'white-ink', Pencil: 'graphite', 'Coloured pencil': 'pencil', Watercolour: 'watercolour', 'Pencil and watercolour': 'wash', Oil: 'oil'},
    read: () => obs.drawn?.mode ?? 'off', write: v => { obs.drawn = v === 'off' ? undefined : { ...obs.drawn, mode: v as NonNullable<typeof obs.drawn>['mode'] }; }});
  // How a drawing is laid: only while one is chosen, and only by the looks that are drawn with a pen.
  const penned = () => finished() && !!obs.drawn && ['ink', 'chalk', 'observer', 'white-ink'].includes(obs.drawn.mode), draw = (patch: Partial<NonNullable<typeof obs.drawn>>) => { obs.drawn = { ...obs.drawn!, ...patch }; };
  add('drawnLines', 'Lines', {visibleWhen: penned, options: {Scanned: 'scans', Grown: 'grown'}, read: () => linesOf(obs.drawn!.mode, obs.drawn!.lines), write: v => draw({ lines: v as 'grown' | 'scans' })}, 'obs');
  add('drawnDots', 'Dots', {visibleWhen: penned, options: {'By the light': 'light', 'Fixed number': 'first'}, read: () => obs.drawn!.dots ?? 'light', write: v => draw({ dots: v as 'light' | 'first' })}, 'obs');
  add('drawnSketch', 'Sketch', {visibleWhen: () => penned() && linesOf(obs.drawn!.mode, obs.drawn!.lines) === 'scans', options: {None: 'none', Arms: 'arms', Galaxy: 'whole', Envelope: 'envelope'}, read: () => obs.drawn!.sketch ?? 'none', write: v => draw({ sketch: v === 'none' ? undefined : v as 'arms' | 'whole' | 'envelope' })}, 'obs');
  add('drawnPen', 'Pen', {visibleWhen: penned, range: [.4, 2.5, .05], logarithmic: true, unit: '×', read: () => obs.drawn!.pen ?? 1, write: v => draw({ pen: Number(v) === 1 ? undefined : Number(v) })}, 'obs');
  add('drawnSlip', 'Slipped inks', {visibleWhen: penned, read: () => !!obs.drawn!.slip, write: v => draw({ slip: !!v })}, 'obs');
  o('autoExposure', 'Display stretch', {visibleWhen:()=>stretched() && !obs.exposureProgram,help:'Adjust brightness without changing the shutter.',segmented: true, options: {Auto: true, Manual: false},
    read: () => !!obs.autoExposure});
  // One metering pattern for every automatic exposure, film bodies included.
  o('meteringMode', 'Metering', {help:'Choose the region used to measure brightness.',visibleWhen: () => onFilm() ? automatic() : stretched() && (obs.exposureProgram ? obs.exposureProgram!=='M' : !!obs.autoExposure),
    read:()=>obs.meteringMode??'matrix',
    options: {Matrix: 'matrix', 'Centre weighted': 'centre', Spot: 'spot', 'Highlight weighted': 'highlight'}});
  const balances = () => !!whiteFor({ ...obs, whiteBalance: 'kelvin', whiteKelvin: 1700 });
  o('whiteBalance', 'White balance', {help: 'The light shown as white. Auto follows the light in the frame; a look keeps its own white.', visibleWhen: balances, read: () => obs.whiteBalance ?? 'auto',
    options: {Auto: 'auto', Sunlight: 'sunlight', 'Starlight (4400 K)': 'starlight', Temperature: 'kelvin'}});
  o('whiteKelvin', 'White at', {help: 'Colour temperature shown as white.', visibleWhen: () => balances() && obs.whiteBalance === 'kelvin', range: [2000, 12000, 50], unit: 'K',
    read: () => obs.whiteKelvin ?? SUNLIGHT});
  o('displayGainMult', 'Brightness', {help:'Multiply display brightness before tone mapping.',visibleWhen: () => finished() && (!!obs.pressProcessing || !obs.exposureProgram && !obs.autoExposure), range: [.15, 4, .05], unit: '×'});
  o('displayGamut', 'Colour space', {help:'Request sRGB or wider Display P3 colour.',visibleWhen: finished, options: {sRGB: 'srgb', 'Display P3': 'display-p3'}});
  const press = {kind:'artistic' as const, visibleWhen:()=>!!presentationSettings(obs)};
  o('pressShoulder','HDR compression',{...press,range:[1,12,.05],read:()=>presentationSettings(obs)?.shoulder??4});
  o('pressDetail','Local contrast',{...press,range:[0,1.5,.05],read:()=>presentationSettings(obs)?.detail??.55});
  o('pressSaturation','Saturation',{...press,range:[0,4,.05],read:()=>presentationSettings(obs)?.saturation??1});
  o('tonemapMode', 'Tone curve', {visibleWhen: stretched,
    options: {Instrument: 'device', Astronomical: 'lupton_asinh', 'Cinematic': 'cinematic_asinh', 'ACES 2': 'filmic_aces'},
    read: () => obs.tonemapMode ?? 'device',
    write: v => { obs.tonemapMode = v === 'device' ? undefined : v as typeof obs.tonemapMode; },
    help: 'Instrument uses the fitted Ideal curve in SDR, ACES 2 in HDR and an astronomical stretch for surveys.'});
  o('showAtRest','Show galaxy at rest',{visibleWhen:()=>!!obs.look,read:()=>!!obs.showAtRest,
    help:'Colour this galaxy as someone beside it would see it. Background galaxies keep their redshift.'});
  o('halphaNarrowbandWeight','Hα weight',{help:'Contribution of narrowband hydrogen emission.',range:[0,5,.01],
    visibleWhen:()=>obs.surveyPreset==='hst_true_halpha',read:()=>obs.halphaNarrowbandWeight??0});
  o('luptonQ', 'Compression', {range: [1.5, 16, .25], visibleWhen: () => stretched() && (obs.tonemapMode === 'lupton_asinh' || (!obs.tonemapMode && instrument().presetId !== 'ideal_space')),
    help: 'Lupton Q compresses bright regions to reveal faint structure.'});
  o('preferHdrDisplay', 'HDR display', { visibleWhen: () => stretched() && (obs.tonemapMode === 'filmic_aces' || (!obs.tonemapMode && instrument().presetId === 'ideal_space')), help: 'Use ACES 2 HDR on extended-range displays. Survey stretches stay at reference white.'});

  for (const control of controls.slice(telescopeStart)) {
    // Both exposure graphs own these controls and supply film visibility.
    if (control.id==='meteringMode' || control.id==='stackCount') continue;
    const visible = control.visibleWhen;
    control.visibleWhen = () => !onFilm() && (!visible || visible());
  }
  tab = 'galaxy';
  section = 'Sky';
  defaults = {};
  o('enableDeepField', 'Background galaxies',{help:'Include distant galaxies behind the target.'});
  o('universeSky', 'Real places', {read:()=>!!obs.universeSky, visibleWhen:()=>!!obs.enableDeepField, help:'The galaxies behind are those of one seeded universe. Choose one, fly to it. The first sky takes a minute.'});
  o('farSky', 'Keep the far sky', {read:()=>!!obs.farSky, help:'Inside a galaxy, keep its light and dust by direction and march again only what has shifted.'});
  o('compactBackground', 'Arcminute field', {read:()=>!!obs.compactBackground, visibleWhen:()=>!!obs.enableDeepField && !obs.universeSky});
  o('deepFieldDensity', 'Galaxy density', {requires: 'enableDeepField', range: [0, 2.5, .01], visibleWhen: () => !!obs.enableDeepField && !obs.universeSky});
  o('enableForegroundStars', 'Foreground stars', {read:()=>!!obs.enableForegroundStars, help:'Include Milky Way stars in front of the target.'});
  o('cirrusStrength', 'Foreground dust', {range: [0, 1, .02], help: 'Galactic cirrus (IFN) in the foreground sky.'});
  // The first light (src/kinds/early): behind everything, in every band that sees 2.7 K. Its own contrast is one part in 100 000.
  const first = {visibleWhen:()=>obs.firstLight!==false};
  o('firstLight', 'First light', {read:()=>obs.firstLight!==false, help:'The microwave background, the last layer behind everything: a black body of 2.7255 K. Invisible to the eye; seen from about 0.2 mm to radio at a chosen wavelength.'});
  o('firstLightGain', 'First light, contrast', {...first, range:[1,12000,1], logarithmic:true, unit:'×', read:()=>obs.firstLightGain ?? 1,
    caption:()=>(obs.firstLightGain ?? 1)===1 ? 'True contrast: looks even' : `Ripples × ${Math.round(obs.firstLightGain!).toLocaleString('en')}`, help:'1 is the truth: ripples of a few parts in 100 000, which no picture can show. Anything else raises them all alike.'});
  o('firstLightToGo', 'First light, distance', {...first, range:[-60,13880,1], unit:'Mpc to go', read:()=>obs.firstLightToGo ?? 13880, write:v=>{ if (Number(v)>=13880) delete obs.firstLightToGo; else obs.firstLightToGo=Number(v); },
    help:'Flight to the wall with the clock stopped. A real traveller never reaches it: time goes on, and the wall recedes and cools.'});
  o('firstLightMatched', 'First light, seen as', {...first, range:[0,6000,50], unit:'K', read:()=>obs.firstLightMatched ?? 0, help:'Scales wavelengths so that the mean sky looks like a body of this temperature, at the brightness of a galaxy. 0 leaves the bands as they are.'});
  o('firstLightSheet', 'First light, map', {...first, options:{Off:'off','False colour':'camera','Whole sky':'oval'}, read:()=>obs.firstLightSheet ?? 'off', write:v=>{ if (v==='off') delete obs.firstLightSheet; else obs.firstLightSheet=v as 'camera'|'oval'; }, help:'Labelled view: blue is colder, red is warmer than the mean, by the range below. The whole map takes many minutes the first time.'});
  const sheet = {visibleWhen:()=>obs.firstLight!==false && !!obs.firstLightSheet};
  o('firstLightLimit', 'Map range', {...sheet, range:[30,4000,10], logarithmic:true, unit:'µK', read:()=>obs.firstLightLimit ?? 330});
  o('firstLightPolarised', 'Polarisation', {...sheet, read:()=>!!obs.firstLightPolarised, help:'Texture along the direction of polarisation; its depth is the strength.'});
  o('firstLightPatch', 'Deep patch', {...first, read:()=>!!obs.firstLightPatch, help:'16 by 9 degrees with every scale from the shared field and nothing drawn at random.'});
  o('firstLightCluster', 'Cluster in front', {...first, read:()=>!!obs.firstLightCluster, help:'Two merging clusters at redshift 0.3: dark below 217 GHz, bright above.'});
  o('web', 'Cosmic web', {options:{Off:'off','From 30 Mpc':'picture','From here':'here','Flight outward':'flight','Infrared deep field':'deep-field',...Object.fromEntries(Object.entries({ ...LIT, ...CLOSE }).map(([id, l]) => [l.label, id])),'One galaxy, ten ages':'one-galaxy','Far galaxy, by eye':'by-eye','Far galaxy, bands follow it':'by-camera'}, read:()=>obs.web ?? 'off', write:v=>{ if (v==='off') delete obs.web; else obs.web=v as NonNullable<typeof obs.web>; },
    help:'Labelled view: matter between the galaxies, violet where its gas is cool, amber where it is hot. Galaxies in their own light, drawn too large. The first view takes minutes.'});
  const pair = () => obs.web==='by-eye'||obs.web==='by-camera';
  o('webRedshift', 'Web, redshift', {visibleWhen:()=>obs.web==='picture'||obs.web==='here'||pair(), range:[0,14,.1], read:()=>obs.webRedshift ?? (pair() ? 1.6 : 0), help:'By eye, a far galaxy turns red and then dark, because its light is stretched. Bands that follow the redshift see its own visible light. Dimming with distance is taken out, and the nearest of six redshifts is shown.'});
  o('webMoment', 'Flight, moment', {visibleWhen:()=>obs.web==='flight', range:[SPAN[0],+SPAN[1].toFixed(2),1/FPS], unit:'s', read:()=>obs.webMoment ?? 0, write:v=>{ delete obs.webGone; obs.webMoment=Number(v); }, caption:()=>flightWords(obs.webMoment ?? 0),
    help:'The flight outward as a film: out of a galaxy like ours, along one line of sight to the first stars, through the dark ages and into the glow of the last scattering. Slow where there is much to see, fast in between.'});
  o('webGone', 'Web, distance', {visibleWhen:()=>obs.web==='flight', range:[8,9700,1], unit:'Mpc', read:()=>obs.webGone ?? 17, write:v=>{ delete obs.webMoment; obs.webGone=Number(v); }, help:'Outward with the clock stopped: each place is shown at the age its light left.'});
  o('webAge', 'Galaxy, age', {visibleWhen:()=>obs.web==='one-galaxy', range:[AGES[0]!,AGES.at(-1)!,.05], unit:'billion years', read:()=>obs.webAge ?? AGES.at(-1)!, help:'One galaxy from 450 million years after the start to today, all at one scale. The nearest of ten ages is shown.'});
  o('webGrow', 'Web, size of galaxies', {visibleWhen:()=>!!obs.web && obs.web!=='deep-field' && !isLit(obs.web) && !youngOf(obs), range:[1,12,.5], unit:'×', read:()=>obs.webGrow ?? 6});
  let savedSky = {enableDeepField:true,deepFieldDensity:.35,enableForegroundStars:false,cirrusStrength:.14};
  const isolated = () => !(obs.enableDeepField && obs.deepFieldDensity) && !obs.enableForegroundStars && !obs.cirrusStrength;
  add('toggleIsolated', 'Isolate galaxy', {caption: () => isolated() ? 'Restore sky' : 'Isolate galaxy', action: () => {
    if (isolated()) {
      Object.assign(obs,savedSky);
    } else {
      savedSky = {enableDeepField:!!obs.enableDeepField,deepFieldDensity:obs.deepFieldDensity ?? 0,
        enableForegroundStars:!!obs.enableForegroundStars,cirrusStrength:obs.cirrusStrength ?? 0};
      obs.enableDeepField = false;
      obs.enableForegroundStars = false;
      obs.cirrusStrength = 0;
    }
  }});

  section = 'Dark matter';
  const dark = {visibleWhen: () => !!obs.darkMatter};
  o('darkMatter', 'Show dark matter', {read: () => !!obs.darkMatter,
    help: 'Lay the mass inferred from gravity under the visible galaxy. It is a model, not something seen.'});
  o('darkMatterMix', 'Light to dark matter', {...dark, range: [0, 1, .01], read: () => obs.darkMatterMix ?? .5,
    help: '0 shows only light, 1 only dark matter. In the middle the light is in full and the dark matter a little dimmed.'});
  o('darkMatterRange', 'Scale', {...dark, read: () => obs.darkMatterRange ?? 'galaxy',
    options: {'Galaxy · 0.3 to 3000': 'galaxy', 'From inside · 10 to 3000': 'sky', 'Web · 0.03 to 300, 20 Mpc deep': 'web'},
    help: 'Suns per square parsec. The scale never follows the camera, so a brightness always means the same mass.'});
  o('darkMatterQuantity', 'Shows', {...dark, read: () => obs.darkMatterQuantity ?? 'column',
    options: {Mass: 'column', 'Clumps (density squared, not mass)': 'squared', 'Trail (change from the smooth halo)': 'contrast'}});
  o('darkMatterPlace', 'Surroundings', {...dark, read: () => obs.darkMatterPlace ?? 'field',
    options: {'Neighbours and threads': 'field', 'Heart of a cluster': 'cluster', 'Two clusters after a collision': 'collision'}});
  o('darkMatterClumps', 'Clumps', {...dark, read: () => obs.darkMatterClumps !== false, help: 'Their number and masses follow simulations; their places are one random draw.'});
  o('darkMatterGas', 'Hot gas in a merger', {...dark, read: () => obs.darkMatterGas !== false});
  o('darkMatterExposure', 'Exposure follows distance', {...dark, read: () => !!obs.darkMatterExposure, help: 'Longer from afar, shorter from inside. Turn off to set the exposure yourself.'});
  o('darkMatterLegend', 'Scale on the picture', {...dark, read: () => obs.darkMatterLegend !== false});

  // What the fields hold, in place of the light (engine/camera/observe/numbers.ts).
  section = 'Numbers';
  const shows = (...ids: string[]) => ({visibleWhen: () => !!obs.numbers && (!ids.length || ids.includes(obs.numbers))});
  const ofGas = ['gas', 'element', 'abundance', 'metallicity', 'density', 'temperature', 'dust', 'mass'];
  o('numbers', 'Show', {read: () => obs.numbers ?? 'light', write: v => { obs.numbers = v === 'light' ? undefined : v as typeof obs.numbers; obs.numbersLow = obs.numbersHigh = undefined; },
    options: {'The light': 'light', ...Object.fromEntries(Object.entries(NUMBERS).map(([id, q]) => [q.label, id])), 'Three at once': 'mix'},
    help: 'Sums along each line of sight of what the model holds, in units. The scale never follows the camera.'});
  o('numbersElement', 'Element', {...shows('element', 'abundance'), read: () => obs.numbersElement ?? (obs.numbers === 'element' ? 'H' : 'O'),
    options: Object.fromEntries(NUMBER_ELEMENTS.map(e => [ELEMENT_NAMES[e], e]))});
  o('numbersForm', 'Atoms', {...shows('element', 'abundance'), read: () => obs.numbersForm ?? 'all', options: {All: 'all', 'In the gas': 'gas', 'In dust grains': 'dust'}});
  o('numbersPhase', 'Only this gas', {...shows(...ofGas), read: () => obs.numbersPhase ?? 'all',
    options: {All: 'all', Molecular: 'molecular', Atomic: 'atomic', 'Cold atomic': 'cold', 'Warm atomic': 'warm'}});
  o('numbersRamp', 'Colours', {visibleWhen: () => !!obs.numbers && obs.numbers !== 'mix', read: () => obs.numbersRamp ?? 'embers',
    options: {Embers: 'embers', Sea: 'sea', Violet: 'violet', Grey: 'grey', Rainbow: 'rainbow', 'Two-sided': 'two-sided'}});
  o('numbersLight', 'Light under it', {...shows(), range: [0, 1, .01], read: () => obs.numbersLight ?? 0});
  o('numbersDetail', 'Pixels a ray', {...shows(), tier: 'advanced', range: [1, 8, 1], read: () => obs.numbersDetail ?? 2, help: 'Bounds the cost: 2 takes a quarter of the rays of 1.'});
  o('numbersLegend', 'Scale on the picture', {...shows(), read: () => obs.numbersLegend !== false});

  // By something other than the light that is there (senses/).
  section = 'Other senses';
  add('nightVision', 'Night vision', {read: () => obs.sense === 'night', write: v => { obs.sense = v ? 'night' : undefined; }, help: 'Light from green to the near infrared, counted electron by electron.'});
  const night = () => obs.night ?? {kind: 'goggles' as const};
  add('nightKind', 'Seen with', {visibleWhen: () => obs.sense === 'night', read: () => night().kind, write: v => { obs.night = {...night(), kind: v as 'goggles' | 'camcorder'}; }, options: {Goggles: 'goggles', Camcorder: 'camcorder'}});
  add('nightWhite', 'Phosphor', {visibleWhen: () => obs.sense === 'night' && night().kind === 'goggles', read: () => night().white ? 'white' : 'green', write: v => { const {white: _was, ...rest} = night(); void _was; obs.night = {...rest, ...v === 'white' ? {white: true as const} : {}}; }, options: {Green: 'green', White: 'white'}});
  o('sense', 'See by', {visibleWhen: () => obs.sense !== 'night' && !!obs.sense || obs.sense !== 'night' && session.senses && !!(session.starSystem?.scene ?? session.renderer.bodies), read: () => obs.sense ?? 'light', write: v => { obs.sense = v === 'light' ? undefined : v as typeof obs.sense; }, options: {Light: 'light', Echoes: 'sound', 'Laser distance': 'laser', Warmth: 'heat'},
    help: 'Echoes of knocks in the air of a world, how far a laser goes, or how warm each surface is. Colours are a key, not light.'});
  o('senseAt', 'Time after the knock', {visibleWhen: () => obs.sense === 'sound', range: [0, 4, .01], read: () => obs.senseAt ?? .12});
  o('senseCold', 'Coldest', {visibleWhen: () => obs.sense === 'heat', range: [-270, 1500, 1], unit: '°C', read: () => obs.senseCold ?? -12});
  o('senseWarm', 'Warmest', {visibleWhen: () => obs.sense === 'heat', range: [-269, 1501, 1], unit: '°C', read: () => obs.senseWarm ?? 30});
  o('senseLegend', 'Key on the picture', {visibleWhen: () => !!obs.sense && obs.sense !== 'night', read: () => obs.senseLegend !== false});

  section = 'Dark matter';
  p('haloModel', 'Halo behind the rotation curve', {tier: 'advanced', visibleWhen: () => !isAccepted(params), read: () => params.haloModel ?? 'hernquist',
    options: {'As before': 'hernquist', 'Corrected (same as this view)': 'contracted'},
    help: 'The corrected halo keeps its outer mass and is drawn in by stars and gas. It changes orbits and disc heights.'});

  section = 'Lensing';
  o('enableLensing', 'Strong lensing',{help:'Bend background light around the foreground mass.',write:v=>{
    obs.enableLensing=Boolean(v);
    if (v) obs.directRadiance=undefined;
  }});
  defaults = {visibleWhen: () => !!obs.enableLensing, requires: 'enableLensing'};
  o('lensMode', 'Lens model', {options: {'Single galaxy': 'single', 'Quasar cross': 'quasar_cross', 'Galaxy cluster': 'cluster', 'Double ring': 'double_ring'}});
  o('einsteinRadius', 'Einstein radius', {range: [0, 3, .02], help: 'Ring radius θ_E in ' + scale + '.'});
  o('lensAxisRatioQ', 'Axis ratio', {range: [.2, .999, .001], help: 'Lens flattening q_L. Values near one give a circular lens.'});
  o('enableLensedSource', 'Background source');
  const source = () => !!obs.enableLensing && !!obs.enableLensedSource;
  o('sourceScale', 'Source size', {visibleWhen: () => source() && obs.lensMode !== 'quasar_cross',
    range: [.01, .6, .005], help: 'Angular scale of the extended background galaxies.'});
  o('lensLock', 'Follow lens axis', {visibleWhen: source, help: 'Keep the source aligned with the lens as you orbit.'});
  o('sourceOffsetX', 'Horizontal offset', {visibleWhen: source, range: [-1.2, 1.2, .005], help: 'Source β_x in ' + scale + '.'});
  o('sourceOffsetY', 'Vertical offset', {visibleWhen: source, range: [-1.2, 1.2, .005], help: 'Source β_y in ' + scale + '.'});
  o('sourceRedshiftZ', 'Source redshift', {range: [.5, 4.5, .05], help: 'Sets the lensing distance ratio. In double rings this sets the outer plane.'});
  defaults.tier = 'advanced';
  o('lensCoreRadius', 'Core radius', {range: [0, .25, .002], help: 'Softening radius s_c of the non-singular isothermal ellipsoid (NIE).'});
  o('lensPaDeg', 'Major axis angle', {range: [-90, 90, 1], unit: degrees});
  o('shearGamma', 'External shear', {range: [0, .3, .005], help: 'Distortion γ_ext due to nearby masses.'});
  d('showCriticalCaustics', 'Critical curve', {kind: 'diagnostic', help: 'Where the lens mapping becomes singular (det J = 0).'});

  tab = 'navigation';
  section = 'Camera';
  defaults = {};
  const fly = () => camera.mode === 'fly';
  c('mode', 'Camera mode', {segmented: true, options: {Orbit: 'orbit', Fly: 'fly'}, read: () => camera.mode ?? 'orbit',
    write: value => actions.switchCameraMode(value as CameraControlMode)});
  defaults = {visibleWhen: () => !fly(), requires: 'mode'};
  c('inclDeg', 'Inclination', {range: [0, 180, .25], unit: degrees});
  c('azDeg', 'Azimuth', {range: [-180, 180, .25], unit: degrees});
  c('paDeg', 'Roll', {range: [-180, 180, .5], unit: degrees, help: 'Position angle of the camera.'});
  const lens = () => optics(camera,obs);
  tab = 'observation';
  o('unlockOptics','Unlock limits', {
    visibleWhen:()=>true, read:()=>!!obs.unlockOptics,
    write:v=>session.setObs({unlockOptics:!!v}),
    help:'Modify the focal length and entrance pupil beyond the fitted hardware. Relock to restore hardware limits.'});
  o('directRadiance','Light bent by gravity', {
    visibleWhen:()=>true, read:()=>!obs.directRadiance,
    write:v=>{ obs.directRadiance=v ? undefined : true; if (!v) obs.enableLensing=false; }});
  o('zoomLens','Fit 70–200 mm zoom', {
    visibleWhen:()=>!!instrument().lens && !onFilm(), read:()=>!!obs.zoomLens,
    write:v=>session.setObs({zoomLens:!!v})});
  c('focalLength_mm', 'Focal length', {
    range:[.001,1e12,.001], logarithmic:true, unit:'mm',
    deviceRange:()=>{
      const l=lens();
      return obs.unlockOptics || l.custom ? [.001,1e12,.001] : [l.min,l.max,.001];
    },
    openRange:()=>!!obs.unlockOptics || lens().custom,
    visibleWhen:()=>true, lockedWhen:()=>!lens().adjustable,
    read:()=>lens().focal, write:value=>session.setObs({focalLengthM:Number(value)/1000}),
    help:'Optical zoom changes the field at constant distance. Enter a longer focal length for finer sampling.'});
  tab = 'navigation';
  section = 'Camera';
  c('digitalZoom', 'Digital zoom (crop)', {range:[1, 4096, .01], logarithmic:true, unit:'×',
    visibleWhen: () => !onFilm(), read: () => camera.digitalZoom ?? 1, help:'Magnify the recorded image after readout.'});
  defaults.visibleWhen = fly;
  c('flySpeed', 'Speed', {range: [.005, 45, .005], logarithmic: true, read: () => camera.flySpeed ?? 2.2, help: 'Travel speed. Use the wheel to adjust.'});
  c('fovYDeg', 'Field of view', {visibleWhen:()=>fly() && !onFilm(),range: [.00000001,105,.00000001],
    lockedWhen:()=>!lens().adjustable, logarithmic:true, unit:degrees,
    write:value=>{
      const sensorHeight=camera.sensorShortMm!*camera.height/Math.min(camera.width,camera.height);
      const effective=sensorHeight/(2*Math.tan(Number(value)*Math.PI/360)*(camera.framingCrop??1));
      session.setCamera({focalLength_mm:effective});
    },read:()=>camera.fovYDeg??55});
  c('freeZeroGFly', 'Free roll', {visibleWhen: () => true, read: () => !!camera.freeZeroGFly});
  o('motionBlurStrength', 'Motion blur', {range: [0, 1, .05], kind: 'artistic'});
  add('lock', 'Lock pointer', {transient: true, action: actions.togglePointerLock, caption: () => globalThis.document?.pointerLockElement ? 'Release pointer' : 'Lock pointer'});
  section = 'Viewpoints';
  defaults = {};
  const views = viewpoints(session, actions.switchCameraMode);
  // With an in-situ observer the orbit framing is the view from outside.
  const inSitu = () => !!session.activeScenario.camera.pose;
  add('resetCam', 'Reset camera', {action: views.resetCam, caption: () => inSitu() ? 'Outside view' : 'Reset camera'});
  add('observer', 'From the Sun', {action: views.observer, visibleWhen: inSitu});
  add('flyArm', 'Inside a spiral arm', {action: views.flyArm});
  add('zoomArm', 'Spiral arm close-up · 48×', {action: views.zoomArm});

  tab = 'analysis';
  section = 'Rendering';
  p('qualityTier', 'Quality', {options: {Balanced: 'laptop_32k', High: 'desktop_96k', Ultra: 'ultra_180k'},
    write: value => session.applyQualityTier(value as typeof session.qualityTier)});
  add('systemBodies', 'Bodies of a star system', {range: [4, 32, 1], visibleWhen: () => !!session.starSystem?.system,
    read: () => session.starSystem.most, write: value => session.starSystem.setMost(Number(value))});
  section = 'Diagnostics';
  defaults = {kind: 'diagnostic'};
  o('shaderDebugMode', 'Shader view', {options: {Photometric: 0, 'Dust depth': 1, Transmission: 2, 'Level of detail': 3, Scattering: 6},
    write: value => { debug.shaderDebugMode = obs.shaderDebugMode = value as typeof debug.shaderDebugMode; }});
  d('showOctree', 'Cells');
  d('fillCells', 'Fill cells', { read: () => !!debug.fillCells, visibleWhen: () => debug.showOctree });
  d('octreeChannel', 'Cells of', {options: {Dust: 'dust', Gas: 'gas', 'Ionised gas': 'ionised', Stars: 'stars', 'Whole tree': 'whole'},
    visibleWhen: () => debug.showOctree});
  d('showAxesAndDustBox', 'Galactic axes');
  return controls;
}
