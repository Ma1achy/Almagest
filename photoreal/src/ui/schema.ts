import { presentationSettings } from '../graph/press';
import { USE_GAS_FIELD, USE_GALAXY_POTENTIAL } from '../photometric/physics/galaxy-model';
import { idealCamera } from '../photometric/observe/detector';
import { renderGrid } from '../photometric/scene/units';
import { reciprocityWarning, filmDevice, stockOptions, trackedSeconds } from '../photometric/film/device';
import type { RendererSession } from '../session/renderer-session';
import type { CameraControlMode } from '../rosse-core/camera';
import { MERGER_DEFAULT_MTIME, MERGER_MAX_MTIME } from '../photometric/sim/merger-sim';
import { ALL_SCENARIOS, findScenario, type ScenarioFamilyId } from '../photometric/presets';
import { REGISTERED_BANDS, SURVEY_PRESETS } from '../photometric/spectra';
import { defaultSpikeModeForCameraPreset, PHYSICAL_CAMERA_PRESETS, resolveCameraPresetForState } from '../photometric/camera-optics';
import type { SurveyPresetId, ViewSurveyModeId } from '../photometric/types';
import { regimeLabelForWavelength } from '../session/defaults';
import { viewpoints } from './viewpoints';

export type Value = string | number | boolean;
type Scope = 'params' | 'obs' | 'camera' | 'debug';
type Range = [number, number, number];
interface Settings {
  unit?: string;
  range?: Range;
  options?: Record<string, Value>;
  groups?: Record<string, string>;
  help?: string;
  group?: string;
  segmented?: boolean;
  logarithmic?: boolean;
  wide?: boolean;
  visibleWhen?: () => boolean;
  // Offer the prerequisite in search instead of an inoperative input.
  requires?: string;
  transient?: boolean;
  tier?: 'basic' | 'advanced';
  kind?: 'physical' | 'artistic' | 'diagnostic';
  read?: () => Value;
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
  rosse_galaxies: 'Galaxies',
  rosse_mergers: 'Galaxy mergers',
  rosse_lenses: 'Gravitational lenses',
  rosse_layered: 'Multi-plane scenes',
  rosse_stars_artefacts: 'Stars & detector effects',
  rosse_creative: 'Peculiar galaxies',
  tng50_benchmarks: 'IllustrisTNG references',
  gz2_archetypes: 'Galaxy Zoo morphologies',
};
const surveys: Partial<Record<ViewSurveyModeId, SurveyPresetId>> = {
  sdss: 'sdss_opt', decals: 'legacy_grz', hst: 'hst_true_halpha', jwst: 'phangs_jwst',
  euclid: 'euclid_ero', roman: 'roman_wfi', galex: 'galex_uv',
};

export function createSchema(session: RendererSession, actions: {
  setExperiment(key: 'g1b' | 'g2', enabled: boolean): void;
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
    controls.push({id, label, section, tab, scope, tier: 'basic', kind: 'physical', ...defaults, ...settings});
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

  section = 'Structure';
  p('bulge', 'Bulge fraction', {range: [0, 1, .01]});
  p('arms', 'Spiral arms', {range: [0, 24, 1]});
  p('winding', 'Spiral winding', {options: {'Anticlockwise': 1, Clockwise: -1}, help: 'S-wise (+1) or Z-wise (−1).'});
  p('pitchDeg', 'Pitch angle', {range: [5, 52, .5], unit: degrees, help: 'Larger angles open the spiral arms.'});
  p('armStrength', 'Arm contrast', {range: fraction});
  p('bar', 'Bar strength', {range: fraction});
  defaults = advanced;
  p('bulgeSize', 'Bulge radius', {range: [.1, 1.4, .02], help: 'Half-light radius R_e in ' + scale + '.'});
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
  o('enableDust', 'Dust extinction');
  p('dust', 'Dust optical depth', {range: [0, 1.6, .02]});
  p('knots', 'Star formation', {range: fraction});
  defaults = advanced;
  o('volumetricScattering', 'Scattered light', {range: [0, 2.5, .02]});
  o('godRayStrength', 'Light shafts', {range: [0, 2.5, .02], kind: 'artistic'});
  o('dustAlbedo', 'Dust reflectivity', {range: [0, .92, .01], help: 'Dust albedo ω_V, the fraction scattered rather than absorbed (Draine 03).'});
  o('hgAnisotropyG', 'Forward scattering', {range: [-.5, .9, .01], help: 'Positive g_HG favours scattering along the incident ray.'});
  o('multiScatterBoost', 'Cloud glow', {range: [.2, 1.6, .02], kind: 'artistic', help: 'Boosts light scattered more than once.'});

  section = 'Experimental';
  defaults = {};
  add('g1b', 'G1b · Galaxy potential', {
    transient: true, read: () => USE_GALAXY_POTENTIAL,
    write: value => actions.setExperiment('g1b', !!value),
    caption: () => 'Use gravity to shape spiral arms and rings. Reloads the scene.',
  });
  add('g2', 'G2 · Volumetric gas', {
    transient: true, read: () => USE_GAS_FIELD,
    write: value => actions.setExperiment('g2', !!value),
    caption: () => 'Trace dust through 3D gas clouds. Reloads the scene.',
  });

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
  add('play', 'Play', {visibleWhen: timeline, caption: () => session.timelinePlaying ? 'Pause' : 'Play',
    action: () => { session.timelinePlaying = !session.timelinePlaying; }});
  add('resetTime', 'Reset', {visibleWhen: timeline, action: () => {
    session.timelinePlaying = false;
    session.setParams({mTime: MERGER_DEFAULT_MTIME});
  }});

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
  defaults.group = 'Streams, shells & satellites';
  p('streamStrength', 'Tidal streams', {help: 'Streams of stripped stars with Küpper overdensities.'});
  p('tidalShells', 'Shells');
  p('shellTime', 'Shell age', {range: [20, 140, 1], help: 'Time since infall, t_shell.'});
  p('companions', 'Dwarf satellites', {range: [0, 1, .05]});
  p('gcSwarm', 'Globular clusters');
  defaults.group = 'Environment';
  p('warpStrength', 'Disc warp', {range: [0, 1.2, .02]});
  p('ramPressure', 'Ram pressure', {help: 'Strips gas into a tail as in jellyfish galaxies.'});

  tab = 'observation';
  section = 'Recording medium';
  defaults = {};
  const onFilm = () => !!obs.filmDevice && obs.filmDevice !== 'telescope';
  const instant = () => !!obs.filmDevice && obs.filmDevice !== 'telescope' && filmDevice(obs.filmDevice).reflection;
  const automatic = () => obs.filmAutomatic ?? true;
  o('filmDevice', 'Device', {wide:true, write:v=>{
    obs.filmDevice=v as typeof obs.filmDevice;
    obs.filmIndex=undefined;
    obs.filmProgram=undefined;
  }, read: () => obs.filmDevice ?? 'telescope',
    options: {
      ...stockOptions,
      'AE-1 · CineStill · 2383 print (estimated)':'cinestill_print',
      Telescope:'telescope', 'AE-1 · T-ring 1000 mm f/10 · Portra 400':'prime1000', 'Canon AE-1 · FD 50 mm · Portra 400':'portra',
      'AE-1 · Ektar · NCPS chart scan (estimated)':'ektar_lab',
      'AE-1 · Turquoise · guide scan (estimated)':'turquoise_lab',
      'AE-1 · Purple · guide scan (estimated)':'purple_lab',
      'AE-1 · Metropolis · guide scan (estimated)':'metropolis_lab',
      'AE-1 · Portra 400 · 2011 chart scan (estimated)':'portra_lab',
      'Canon AE-1 · FD 50 mm · Ektar 100':'ektar', 'Canon AE-1 · FD 50 mm · Tri-X 400':'trix',
      'Canon AE-1 · FD 50 mm · CineStill 800T':'cinestill', 'Polaroid SX-70 · 116 mm · ISO 160':'instant',
    }, help:'Film speed is fixed. Faint galaxies need a tracked exposure of minutes or hours.'});
  defaults = {visibleWhen:onFilm, requires:'filmDevice'};
  o('filmIndex','Exposure index',{...advanced,range:[6,12800,1],
    read:()=>obs.filmIndex ?? (obs.filmDevice && obs.filmDevice!=='telescope' ? filmDevice(obs.filmDevice).stock.params.iso : 100)});
  o('filmMeter','Capture metering',{...advanced,options:{'Centre weighted':'centre','Whole frame':'whole','Centre spot':'spot'},
    read:()=>obs.filmMeter??'centre'});
  o('filmAutomatic','Exposure mode',{read:automatic,options:{Automatic:true,Manual:false},
    write:v=>{obs.filmAutomatic=Boolean(v);obs.filmProgram=undefined;},
    optionLabel:v => v ? (obs.filmProgram ?? (instant() ? 'Auto · ' + (session.renderer.filmReading || 'f/8') : 'Shutter priority')) :
      (instant() ? 'Manual · modified shutter' : 'Manual'),
    help:'In low light the AE-1 meter falls back to the selected aperture. The stock SX-70 stops at about 10 s.'});
  o('filmAperture','Aperture',{range:[1.8,16,.1],unit:'f-number',read:()=>obs.filmAperture ?? 1.8,
    visibleWhen:()=>onFilm() && !instant() && obs.filmDevice !== 'prime1000',help:'Used in manual mode or outside the meter range.'});
  o('filmSeconds','Shutter time',{range:[.001,360000,.001],logarithmic:true,unit:'s',
    visibleWhen:()=>onFilm() && !(instant() && automatic()),read:()=>obs.filmSeconds ?? 1/60,
    caption:()=> (obs.filmDevice && obs.filmDevice!=='telescope' &&
      reciprocityWarning(filmDevice(obs.filmDevice).stock,obs.filmSeconds ?? 1/60)) ||
      (automatic() ? session.renderer.filmReading ?? 'Metering…' :
      instant() ? 'Modified SX-70 · f/8' : obs.filmDevice === 'prime1000' ? 'Prime focus · f/10' : (obs.filmSeconds ?? 0)>2 ? 'Bulb' : 'Seconds')});
  o('filmTracking','Track the stars',{read:()=>obs.filmTracking ?? false,
    help:'Compensates for Earth’s rotation. Without tracking, stars drift at 15 arcseconds per second at the equator.'});
  add('filmLong','Try a tracked exposure',{action:()=>{
    obs.filmTracking = true;
    obs.filmAutomatic = false;
    obs.filmAperture = 1.8;
    if (obs.filmDevice && obs.filmDevice !== 'telescope') obs.filmSeconds = trackedSeconds(obs.filmDevice);
  },caption:()=> 'Try a tracked exposure' + (instant() ? ' · modified' : ''),
    help:'Estimated dark-sky exposures. The SX-70 needs a modified shutter.'});
  o('filmTemperatureC','Print temperature',{visibleWhen:instant,range:[13,28,1],unit:'°C',
    read:()=>obs.filmTemperatureC ?? 21,help:'Estimated effect on dye transfer and colour.'});
  o('filmDevelopmentMin','Time since ejection',{visibleWhen:instant,range:[0,15,1/60],unit:'min',
    read:()=>obs.filmDevelopmentMin ?? 15,help:'Time-Zero takes about 5 min, B&W 5–10 min, modern colour 10–15 min.'});
  o('filmSkyMag','Sky brightness',{...advanced,range:[16,26,.1],unit:'mag/arcsec²',read:()=>obs.filmSkyMag ?? 21.8});
  o('filmCrop','Film crop',{...advanced,range:[1,6,.1],unit:'×',read:()=>obs.filmCrop ?? 1,
    help:'Maps the current composition to a smaller central area of the film.'});
  const telescopeStart = controls.length;
  section = 'Filters';
  defaults = {};
  o('viewSurveyMode', 'Observing mode', {options: {
    'Native render': 'mode_a', 'SDSS DR17': 'sdss', 'DESI Legacy DR10': 'decals', 'Hubble ACS': 'hst',
    'JWST NIRCam / MIRI': 'jwst', Euclid: 'euclid', 'Roman WFI': 'roman', 'GALEX ultraviolet': 'galex',
  }, write: value => {
    const mode = value as ViewSurveyModeId;
    const preset = surveys[mode];
    if (preset) session.applySurveyPreset(preset);
    obs.viewSurveyMode = mode;
  }});
  const cameras = Object.values(PHYSICAL_CAMERA_PRESETS);
  const presets = Object.values(SURVEY_PRESETS);
  o('surveyPreset', 'Filter set', {
    groups: Object.fromEntries(presets.map(p => [p.id, PHYSICAL_CAMERA_PRESETS[p.camera].group])),
    options: {
    ...Object.fromEntries(presets.map(p => [p.label, p.id])),
    'Custom channels': 'custom_bands', 'Custom wavelength': 'custom_lambda',
  }, write: value => {
    // A previous observing mode would otherwise silently override the new camera.
    obs.viewSurveyMode = 'mode_a';
    if (value === 'custom_lambda') session.applyContinuousWavelength(obs.bandWavelengthsUm[1]);
    else session.applySurveyPreset(value as SurveyPresetId);
  }});
  add('log10LambdaUm', 'Wavelength', {
    requires: 'surveyPreset', visibleWhen: () => obs.surveyPreset === 'custom_lambda', logarithmic: true, unit: 'µm', range: [.12, 500, .001],
    read: () => obs.bandWavelengthsUm[1], write: v => session.applyContinuousWavelength(Number(v)),
    caption: () => regimeLabelForWavelength(obs.bandWavelengthsUm[1]),
    help: 'Centre wavelength on a logarithmic scale. Enter the value in micrometres.',
  });
  const bands = Object.fromEntries(REGISTERED_BANDS.map(b => [b.id + ' (' + b.effectiveWavelengthUm.toFixed(2) + ' µm)', b.id]));
  ['Red', 'Green', 'Blue'].forEach((name, i) => {
    add('band' + name[0], name + ' channel', {...advanced, options: bands, help: 'Choose a band to switch to custom channels.',
      read: () => session.customBands[i]!, write: value => {
        session.customBands[i] = String(value);
        session.applySurveyPreset('custom_bands');
      }});
  });

  section = 'Telescope';
  const instrument = () => PHYSICAL_CAMERA_PRESETS[resolveCameraPresetForState(
    obs.cameraPreset, obs.viewSurveyMode, obs.surveyPreset, undefined, obs.telescopeOptics)];
  const cameraNames = Object.fromEntries(cameras.map(c => [c.presetId, c.label]));
  o('cameraPreset', 'Instrument', {
    groups: Object.fromEntries(cameras.map(c => [c.presetId, c.group])),
    optionLabel: v => v === 'auto_survey' ? 'Auto · ' + cameraNames[instrument().presetId] : undefined,
    options: {'From filters': 'auto_survey', ...Object.fromEntries(Object.entries(cameraNames).map(([id, name]) => [name, id]))},
    help: 'The pupil sets diffraction spikes and rings. Changing the instrument resets aperture and exposure.',
    read: () => obs.cameraPreset ?? 'auto_survey', write: value => {
      obs.viewSurveyMode = 'mode_a';
      obs.cameraPreset = value === 'auto_survey' ? undefined : value as typeof obs.cameraPreset;
      obs.apertureDiameterM = obs.focalLengthM = obs.exposureTimeSec = obs.stackCount = undefined;
      if (obs.cameraPreset) obs.spikeMode = defaultSpikeModeForCameraPreset(obs.cameraPreset);
      else if (obs.surveyPreset !== 'custom_bands' && obs.surveyPreset !== 'custom_lambda')
        obs.spikeMode = SURVEY_PRESETS[obs.surveyPreset].defaultSpikeMode;
    },
  });
  const effectiveInstrument = () => {
    const cam = instrument();
    return cam.presetId === 'ideal_space' ? idealCamera(cam, obs, renderGrid(params,camera,obs).pixelScaleArcsec) : cam;
  };
  o('apertureDiameterM', 'Aperture', {range: [.007, 15, .001], unit: 'm',
    help: 'Ideal automatically scales the pupil with pixel angle. Set a value for a fixed aperture.',
    read: () => obs.apertureDiameterM ?? effectiveInstrument().apertureDiameterM});
  o('exposureTimeSec', 'Exposure', {range: [.05, 3600, .05], logarithmic: true, unit: 's',
    help: 'Ideal defaults to 4096 combined 300 s exposures. A manual value sets the total seconds per stack entry.',
    read: () => obs.exposureTimeSec ?? effectiveInstrument().exposureTimeSec});
  o('stackCount', 'Stacked exposures', {range: [1, 64, 1], read: () => obs.stackCount ?? instrument().stackCount});
  o('observerLocation', 'Observer location', {options: {
    'From instrument': 'auto', 'At Earth or L2': 'earth', 'In situ': 'in_situ',
  }});
  o('freezeDetectorNoise', 'Freeze sensor noise');
  o('ccdBleed', 'Saturation bleed', {requires: 'cameraPreset', range: fraction, visibleWhen: () => instrument().detectorType === 'ccd',
    help: 'Excess charge spills along CCD columns. Set to zero to disable.',
    write: value => { obs.ccdBleed = Number(value); obs.enableSaturationBleed = !!value; }});
  o('artefactMode', 'Detector artefact', {kind: 'artistic', options: {
    None: 'none', 'Satellite trail': 'trail', 'Ghost reflection': 'ghost', 'Cosmic rays': 'cosmic',
  }});

  section = 'Stretch';
  defaults = {kind: 'artistic', requires: 'autoExposure'};
  const stretched = () => obs.presentMode !== 0;
  o('autoExposure', 'Mode', {segmented: true, options: {Auto: true, Manual: false},
    read: () => stretched() && !!obs.autoExposure, write: v => {
      obs.autoExposure = Boolean(v);
      if (v) obs.presentMode = 1;
    }});
  o('meteringMode', 'Metering', {visibleWhen: () => stretched() && !!obs.autoExposure,
    options: {'Centre weighted': 'centre_weighted', 'Whole frame': 'whole_frame', 'Target only': 'spot_galaxy'}});
  o('adaptationTimeSec', 'Adaptation', {visibleWhen: () => stretched() && !!obs.autoExposure, range: [.1, 4, .05], unit: 's'});
  o('displayGainMult', 'Brightness', {visibleWhen: () => stretched() && !obs.autoExposure, range: [.15, 4, .05], unit: '×'});
  const press = {kind:'artistic' as const, visibleWhen:()=>!!presentationSettings(obs)};
  o('pressShoulder','HDR compression',{...press,range:[1,12,.05],read:()=>presentationSettings(obs)?.shoulder??4});
  o('pressDetail','Local contrast',{...press,range:[0,1.5,.05],read:()=>presentationSettings(obs)?.detail??.55});
  o('pressSaturation','Saturation',{...press,range:[0,4,.05],read:()=>presentationSettings(obs)?.saturation??1});
  o('displayGamut', 'Canvas colour space', {visibleWhen: stretched, options: {sRGB: 'srgb', 'Display P3': 'display-p3'}});
  o('tonemapMode', 'Tone curve', {visibleWhen: stretched,
    options: {Instrument: 'device', Astronomical: 'lupton_asinh', 'ACES 2': 'filmic_aces'},
    read: () => obs.tonemapMode ?? 'device',
    write: v => { obs.tonemapMode = v === 'device' ? undefined : v as typeof obs.tonemapMode; },
    help: 'Instrument uses ACES 2 for the ideal camera and an astronomical stretch for surveys.'});
  o('halphaNarrowbandWeight','Hα weight',{...advanced,range:[0,5,.01],
    visibleWhen:()=>obs.surveyPreset==='hst_true_halpha',read:()=>obs.halphaNarrowbandWeight??0});
  o('luptonQ', 'Compression', {range: [1.5, 16, .25], visibleWhen: () => stretched() && (obs.tonemapMode === 'lupton_asinh' || (!obs.tonemapMode && instrument().presetId !== 'ideal_space')),
    help: 'Lupton Q compresses bright regions to reveal faint structure.'});
  o('presentMode', 'Linear output', { visibleWhen: () => !obs.autoExposure || !stretched(),
    help: 'Canonical linear flux in nanomaggies (nMgy). Bypasses the display stretch.',
    read: () => !stretched(), write: v => { obs.presentMode = v ? 0 : 1; obs.autoExposure = false; }});
  o('preferHdrDisplay', 'HDR display', {...advanced, visibleWhen: () => stretched() && (obs.tonemapMode === 'filmic_aces' || (!obs.tonemapMode && instrument().presetId === 'ideal_space')), help: 'Use ACES 2 HDR on extended-range displays. Survey stretches stay at reference white.'});

  for (const control of controls.slice(telescopeStart)) {
    const visible = control.visibleWhen;
    control.visibleWhen = () => !onFilm() && (!visible || visible());
  }
  section = 'Sky';
  defaults = {};
  o('enableDeepField', 'Background galaxies');
  o('compactBackground', 'Arcminute field', {read:()=>!!obs.compactBackground, visibleWhen:()=>!!obs.enableDeepField});
  o('deepFieldDensity', 'Galaxy density', {requires: 'enableDeepField', range: [0, 2.5, .01], visibleWhen: () => !!obs.enableDeepField});
  o('cirrusStrength', 'Foreground dust', {range: [0, 1, .02], help: 'Galactic cirrus (IFN) in the foreground sky.'});
  let savedCirrus = .14;
  const isolated = () => !(obs.enableDeepField && obs.deepFieldDensity) && !obs.cirrusStrength;
  add('toggleIsolated', 'Isolate galaxy', {caption: () => isolated() ? 'Restore sky' : 'Isolate galaxy', action: () => {
    if (isolated()) {
      obs.enableDeepField = true;
      obs.deepFieldDensity ||= .35;
      obs.cirrusStrength = savedCirrus;
    } else {
      savedCirrus = obs.cirrusStrength || savedCirrus;
      obs.enableDeepField = false;
      obs.cirrusStrength = 0;
    }
  }});

  section = 'Lensing';
  o('enableLensing', 'Strong lensing',{write:v=>{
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
  // Use the f/0.5 limit in air and the existing 4096× navigation range.
  const ideal = PHYSICAL_CAMERA_PRESETS.ideal_space;
  c('focalLength_mm', 'Focal length', {
    range: [ideal.apertureDiameterM * 500, ideal.focalLengthM * 1000 * 4096, 1], logarithmic:true, unit:'mm',
    visibleWhen: () => !onFilm() && !fly() && instrument().presetId === 'ideal_space',
    write: value => session.setObs({focalLengthM:Number(value)/1000})});
  c('digitalZoom', 'Digital zoom (crop)', {range:[1, 4096, .01], logarithmic:true, unit:'×',
    visibleWhen: () => !onFilm(), read: () => camera.digitalZoom ?? 1, help:'Magnify the recorded image after readout.'});
  defaults.visibleWhen = fly;
  c('flySpeed', 'Speed', {range: [.005, 45, .005], logarithmic: true, read: () => camera.flySpeed ?? 2.2, help: 'Travel in disc scale lengths per second. Scroll to adjust.'});
  c('fovYDeg', 'Field of view', {visibleWhen:()=>fly() && !onFilm(),range: [25, 105, 1], unit: degrees, read: () => camera.fovYDeg ?? 55});
  c('freeZeroGFly', 'Free roll', {read: () => !!camera.freeZeroGFly});
  o('motionBlurStrength', 'Motion blur', {range: [0, 1, .05], kind: 'artistic'});
  add('lock', 'Lock pointer', {transient: true, action: actions.togglePointerLock, caption: () => document.pointerLockElement ? 'Release pointer' : 'Lock pointer'});
  section = 'Viewpoints';
  defaults = {};
  const views = viewpoints(session, actions.switchCameraMode);
  add('resetCam', 'Reset camera', {action: views.resetCam});
  add('flyArm', 'Inside a spiral arm', {action: views.flyArm});
  add('zoomArm', 'Spiral arm close-up · 48×', {action: views.zoomArm});

  tab = 'analysis';
  section = 'Rendering';
  p('qualityTier', 'Quality', {options: {'Balanced · 32k': 'laptop_32k', 'High · 96k': 'desktop_96k', 'Ultra · 180k': 'ultra_180k'},
    write: value => session.applyQualityTier(value as typeof session.qualityTier)});
  let developer = new URLSearchParams(location.search).get('dev') === '1';
  add('developer', 'Developer tools', {transient: true, kind: 'diagnostic', read: () => developer, write: value => { developer = !!value; }});
  section = 'Diagnostics';
  defaults = {kind: 'diagnostic', visibleWhen: () => developer, requires: 'developer'};
  o('shaderDebugMode', 'Shader view', {options: {Photometric: 0, 'Dust depth': 1, Transmission: 2, 'Level of detail': 3, Component: 4, Overdraw: 5, Scattering: 6},
    write: value => { debug.shaderDebugMode = obs.shaderDebugMode = value as typeof debug.shaderDebugMode; }});
  o('provenanceFilter', 'Source filter', {options: {'All sources': -1, 'Main structure': 0, 'Fine detail': 2}});
  d('showDepthSlabPlanes', 'Clipmap cells');
  d('showHierarchyTree', 'Hierarchy tree');
  d('showMortonBricks', 'Morton bricks');
  d('showSplatEllipses', 'Splat ellipses');
  d('showAxesAndDustBox', 'Galactic axes');
  d('showFlyReticle', 'Flight reticle');
  const hierarchy = session.renderer.getHierarchy();
  const setDepth = (v: Value) => hierarchy.setRuntimeConfig({maxLevel: Number(v)});
  add('maxHierarchyLevel', 'Split depth', {options: {'0': 0, '1': 1, '2': 2, '3': 3, '4': 4},
    read: () => hierarchy.maxLevel, restore: setDepth, write: setDepth});
  return controls;
}
