import { commonIn, KINDS, LAW_KEYS, setCommon } from '../../universe/common';
import { defects } from '../film/parameters';
import { graphLink, restoreGraph } from '../camera/graph/link';
import { markWhole } from '../link-fields';
import { absolutePitchOffset, USE_GALAXY_POTENTIAL } from '../../makers/galaxy/physics/galaxy-model';
import { migrateCameraV1, restoreCamera, type CameraStateV2 } from '../camera/state';
import { luminosityDistanceMpc } from '../../universe/time/scene-cosmology';
import { galaxyScale } from '../../makers/galaxy/scene/units';
import { USUAL_UNIVERSE, isUniverse } from '../../names/universe';
import type { CameraState, GoToFlightState } from '../../core/camera/state';
import type {
  DebugOverlayConfig,
  ObsState,
  PersistentGalaxyState,
  ProceduralGalaxyParams,
} from '../../makers/galaxy/types';

/** Serialise persistent galaxy state cleanly to formatted JSON. */
export function serializeGalaxyState(state: PersistentGalaxyState): string {
  return JSON.stringify(persistent(state), null, 2);
}

const sceneFields = [
  'kpcPerUnit', 'seed', 'nStellar', 'nDustEmit', 'nFgStars', 'bulge', 'bulgeSize', 'bulgeFlat', 'sersicN', 'thick',
  'halo', 'arms', 'pitchDeg', 'pitchOffsetDeg', 'armStrength', 'armWidth', 'flocc', 'bar', 'barLen', 'barWidth', 'barFraction', 'discBreak', 'discBreakRadius', 'stellarMixing', 'barAngleDeg', 'ring',
  'ringR', 'nRings', 'dust', 'knots', 'intrinsicLum1e6LsunR', 'scaffoldOnly',
  'unrestricted', 'qualityTier', 'enableDiffuseStellar', 'enableFractalDust', 'enableHiiNebulae', 'smallNebulae', 'softHaloEdge', 'craftedGas', 'gatheredClouds', 'liveEddies', 'regionHistory', 'jets', 'study',
  'enableStarClusters', 'enableCameraStars', 'bpPseudobulge', 'warpStrength', 'warpAngleDeg', 'placeThick', 'placeWarp', 'placeWarpAngle', 'lopsidedM1', 'uneven', 'encounterMyr', 'groupMembers', 'groupTimeMyr',
  'quenchRadius', 'agnStrength', 'agnConeDeg', 'clumpVdi', 'tidalShells', 'streamStrength', 'mergerSep',
  'mergerAngleDeg', 'mergerMassRatio', 'collisionalRing', 'polarRing', 'polarTiltDeg', 'ramPressure',
  'ramAngleDeg', 'gcSwarm', 'winding', 'vary', 'prolate', 'isophoteTwistDeg', 'coreBreak',
  'jetStrength', 'jetTiltDeg', 'shellTime', 'shellAxisDeg', 'streamCount', 'outerTail',
  'haloModel', 'irregularMode', 'mergerActive', 'mStage', 'mTime', 'mPeri', 'mSpin1', 'mSpin2', 'mTilt', 'mEcc',
  'mFriction', 'mType1', 'mType2', 'mArms1', 'mArms2', 'mBar1', 'mBar2', 'companions',
  'subjectMode', 'starSubjectBright', 'alfvenMach', 'drivingB',
  'generator', 'starGroups', 'regionMaker', 'scatteredLight', 'cloudThreads', 'gasFraction', 'molecularFraction', 'starFormationRate', 'gasOH', 'ages', 'births',
  'mNode1Deg', 'mNode2Deg', 'localIsm', 'localBubble', 'solarNeighbourhood', 'molecularRing', 'outerRing', 'nuclearRing', 'nuclearBar', 'barAgeGyr',
  'lookbackGyr', 'stellarTimeMyr', 'tidalProgenitor', 'enablePopulationStars', 'placements', 'flows',
] as const satisfies readonly (keyof ProceduralGalaxyParams)[];
// A parameter left out here is lost in every kept picture and link, and the view opens on another galaxy. A new one does not compile until it stands above.
type Forgotten = Exclude<keyof ProceduralGalaxyParams, typeof sceneFields[number]>;
const none: Forgotten extends never ? true : Forgotten = true;
void none;

const observationFields = [
  'surveyPreset', 'bandPalette', 'bandIds', 'bandWavelengthsUm', 'bandWidths', 'bandWhiteK', 'bandTint', 'bandLabels', 'distanceMpc', 'redshiftZ',
  'enableDust', 'presentMode', 'viewSurveyMode', 'telescopeOptics',
  'provenanceFilter', 'dustShafts', 'displayGainMult', 'halphaNarrowbandWeight', 'shaderDebugMode',
  'darkMatter', 'darkMatterMix', 'darkMatterRange', 'darkMatterQuantity', 'darkMatterPlace', 'darkMatterClumps', 'darkMatterGas', 'darkMatterLegend', 'darkMatterExposure',
  'numbers', 'numbersElement', 'numbersPhase', 'numbersForm', 'numbersMix', 'numbersRamp', 'numbersLow', 'numbersHigh', 'numbersLight', 'numbersLegend', 'numbersDetail',
  'sense', 'senseAt', 'senseCold', 'senseWarm', 'senseLegend', 'night',
  'enableDeepField','skyBudgetBytes','skyBudgetMs', 'universeSeed', ...KINDS, ...LAW_KEYS, 'universeAt', 'farSky',
  'firstLight', 'firstLightGain', 'firstLightToGo', 'firstLightMatched', 'firstLightSheet', 'firstLightLimit', 'firstLightPolarised', 'firstLightCluster', 'firstLightPatch', 'firstLightSeed', 'firstLightMotion', 'firstLightQuality', 'web', 'webRedshift', 'webGone', 'webMoment', 'webAge', 'webGrow', 'enableForegroundStars', 'spikeMode',
  'enableLensing', 'einsteinRadius', 'lensAxisRatioQ', 'lensCoreRadius', 'lensPaDeg', 'shearGamma',
  'shearPhiDeg', 'enableLensedSource', 'sourceOffsetX', 'sourceOffsetY', 'sourceScale', 'sourceRedshiftZ',
  'lensMode', 'lensedDrawing', 'lensLock', 'cirrusStrength', 'artefactMode', 'ccdBleed', 'luptonQ', 'pressProcessing',
  'pressShoulder', 'pressDetail', 'pressSaturation',
  'volumetricScattering', 'multiScatterBoost',
  'directRadiance', 'exposureProgram', 'flash', 'torch', 'surveyReplay', 'surveyStretch', 'iso', 'filmProgram', 'filmIndex',  'filmDevice', 'filmSeconds', 'filmAperture', 'filmAutomatic', 'filmTracking', 'filmHandHeld', 'filmCrop', 'filmSkyMag', 'filmTemperatureC', 'filmDevelopmentMin', 'filmExposureIndex', 'filmGrainPerExposure', 'filmLeak', 'filmLeakStyle', 'filmAgeYears', 'filmStorageC', 'filmPullSpeed', 'filmShield', 'filmPocket', 'filmSpread', 'filmPresentation', 'filmFrameEdition',
  'filmDoseMRPerYear', 'filmDust', 'filmHair', 'filmScratches', 'filmLightPiping', 'filmBackingFog', 'filmPressureMarks', 'filmFrameNumber',
  'cameraPreset', 'unlockOptics', 'zoomLens', 'rotatorDeg', 'pulseFuv', 'pulseNuv', 'apertureDiameterM', 'focalLengthM', 'exposureTimeSec', 'gainEPerAdu', 'stackCount',
  'fullWellElectrons', 'readNoiseElectrons', 'skyMagArcsec2', 'observerLocation', 'eclipticLatitudeDeg',
  'freezeDetectorNoise', 'detectorFrame',
  'enableSaturationBleed', 'look', 'lookChosen', 'ownCamera', 'whiteBalance', 'whiteKelvin', 'drawn', 'overlays', 'showAtRest', 'tonemapMode', 'autoExposure', 'meteringMode', 'exposureGlide', 'meterByArea', 'farWings', 'hazeShadows', 'litExposure', 'litFilm',
  'displayGamut', 'displayHeadroom', 'preferHdrDisplay', 'motionBlurStrength',
] as const satisfies readonly (keyof ObsState)[];

/** What a drawn look is made of (engine/drawn/paint/stage.ts DrawnSettings), without what the renderer hands on by itself. */
const drawnFields = ['mode', 'sketch', 'pen', 'colour', 'slip', 'own', 'wobble', 'dots', 'lines', 'only'] as const satisfies readonly (keyof NonNullable<ObsState['drawn']>)[];
const DRAWN_MODES: Record<NonNullable<ObsState['drawn']>['mode'], true> = { ink: true, chalk: true, observer: true, 'white-ink': true, pencil: true, graphite: true, oil: true, watercolour: true, wash: true };
/** A drawn look out of a stranger's link: one that there is no paper for is none. */
const drawnOf = (d: ObsState['drawn']) => d && typeof d === 'object' && Object.hasOwn(DRAWN_MODES, d.mode) ? captureFields(d, drawnFields) as NonNullable<ObsState['drawn']> : undefined;

export const cameraFields = [
  'inclDeg', 'azDeg', 'paDeg', 'winding', 'zoom', 'width', 'height', 'baseScale256', 'sensorShortMm', 'orbitDistance', 'ownFraming', 'aim', 'panGal', 'deviceId', 'filmFocalMm', 'focalLength_mm', 'framingCrop', 'digitalZoom',
  'mode', 'flyPos', 'flyQuat', 'fovYDeg', 'flySpeed', 'nearClip', 'flyBankRad', 'freeZeroGFly',
  'flyVel', 'autoDistanceSpeed', 'goToFlight',
] as const satisfies readonly (keyof CameraState)[];

const flightFields = [
  'startPos', 'endPos', 'targetPos', 'startQuat', 'endQuat', 'startBankRad', 'elapsedSec', 'durationSec',
] as const satisfies readonly (keyof GoToFlightState)[];

const overlayFields = [
  'shaderDebugMode', 'showAxesAndDustBox', 'showOctree', 'fillCells', 'octreeChannel', 'hideGalaxies',
  'showCriticalCaustics',
] as const satisfies readonly (keyof DebugOverlayConfig)[];

function capturePrimitive(value: unknown): boolean {
  return value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean';
}

function plainRecord(value: unknown, depth = 3): boolean {
  if (capturePrimitive(value) || value === undefined) return true;
  return depth > 0 && typeof value === 'object' && (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) && Object.values(value as object).every(v => plainRecord(v, depth - 1));
}

function captureFields<T extends object>(state: T, fields: readonly (keyof T)[]): Partial<T> {
  const result: Partial<T> = {};
  for (const key of fields) {
    const value = state[key];
    if (capturePrimitive(value)) result[key] = value;
    else if (Array.isArray(value) && value.every(capturePrimitive)) result[key] = value.slice() as T[typeof key];
    // Lists of small records, such as the galaxies of a group: numbers, words and lists of them, nothing else.
    else if (Array.isArray(value) && value.every(v => plainRecord(v))) result[key] = structuredClone(value) as T[typeof key];
  }
  return result;
}

/** A map out of a stranger's link: names of records and a step, nothing else. */
const mapOver = (m: ObsState['worldMap']): ObsState['worldMap'] => { const name = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v); return m && typeof m === 'object' && name(m.id) ? { id: m.id, ...Array.isArray(m.over) && m.over.some(name) ? { over: m.over.filter(name).slice(0, 12) } : {}, ...Number.isInteger(m.at) && m.at! > 0 && m.at! < 1000 ? { at: m.at! } : {} } : undefined; };

/** A flashlight out of a stranger's link, white or of one wavelength: three numbers, each held to what can be set. */
const torchOf = (t: ObsState['torch']): ObsState['torch'] => { const held = (v: unknown, [lo, hi]: readonly [number, number]) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null; if (!t || typeof t !== 'object') return undefined; if ('um' in t) { const watts = held(t.watts, TORCH.watts), um = held(t.um, TORCH.um), degrees = held(t.degrees, TORCH.degrees); return watts === null || um === null || degrees === null ? undefined : { watts, um, degrees }; } const lumens = held(t.lumens, TORCH.lumens), degrees = held(t.degrees, TORCH.degrees), kelvin = held(t.kelvin, TORCH.kelvin); return lumens === null || degrees === null || kelvin === null ? undefined : { lumens, degrees, kelvin }; };
/** What a flashlight can be set to. */
export const TORCH = { lumens: [50, 5000], degrees: [8, 60], kelvin: [2900, 5000], /** In infrared: light sent out, and its wavelength. */ watts: [.1, 50], um: [.7, 1.7] } as const;

/** Night vision out of a stranger's link: which instrument, and its switches. */
const nightOf = (n: ObsState['night']): ObsState['night'] => n && typeof n === 'object' && (n.kind === 'goggles' || n.kind === 'camcorder') ? { kind: n.kind, ...n.white === true ? { white: true as const } : {}, ...n.lamp === true ? { lamp: true as const } : {} } : undefined;

/** Export only the documented viewport settings, including from an imported share link. */
export function snapshotViewportState(state: PersistentGalaxyState, overlay: DebugOverlayConfig | null) {
  const obs = captureFields(state.obs, observationFields);
  // Spread multipliers are a nested record. Copy only the declared defect
  // keys so history and PNG metadata never retain arbitrary link contents.
  if (state.obs.filmDefects && typeof state.obs.filmDefects === 'object') {
    obs.filmDefects = captureFields(state.obs.filmDefects, defects);
  }
  const drawn = drawnOf(state.obs.drawn); if (drawn) obs.drawn = drawn;
  const night = nightOf(state.obs.night); if (night) obs.night = night;
  const torch = torchOf(state.obs.torch); if (torch) obs.torch = torch;
  const worldMap = mapOver(state.obs.worldMap); if (worldMap) obs.worldMap = worldMap;
  const camera = captureFields(state.camera, cameraFields);
  if (state.camera.ownFraming) camera.ownFraming = captureFields(state.camera.ownFraming, ['was', 'digital', 'set']) as CameraState['ownFraming'];
  if (state.camera.goToFlight && typeof state.camera.goToFlight === 'object') {
    Object.assign(camera, { goToFlight: captureFields(state.camera.goToFlight, flightFields) });
  }
  return {
    scene: {
      version: state.version,
      ...markWhole(state.params),
      params: captureFields(state.params, sceneFields),
      camera: migrateCameraV1(camera, state.params, state.obs),
      obs,
    },
    debugOverlay: overlay ? captureFields(overlay, overlayFields) : null,
  };
}

/** Add uncompressed UTF-8 provenance before IEND, preserving the existing PNG chunks. */
export async function embedViewportMetadata(png: Blob, json: string): Promise<Blob> {
  // A canvas-created PNG ends with the fixed, zero-length IEND chunk.
  const iend = Uint8Array.of(0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130);
  const endStart = png.size - iend.length;
  const end = new Uint8Array(await png.slice(endStart).arrayBuffer());
  if (endStart < 8 || end.length !== iend.length || !iend.every((byte, i) => end[i] === byte)) {
    throw new Error('Viewport PNG has no terminal IEND chunk');
  }

  const data = new TextEncoder().encode('Almagest viewport\0\0\0\0\0' + json);
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set([105, 84, 88, 116], 4); // iTXt
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, -4)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  view.setUint32(chunk.length - 4, (crc ^ 0xffffffff) >>> 0);
  return new Blob([png.slice(0, endStart), chunk, end], { type: 'image/png' });
}

function persistent(state: PersistentGalaxyState) {
  const camera = migrateCameraV1(state.camera,state.params,state.obs);
  return {...state,camera};
}

/** Encode state into a shareable URL hash string. */
export function encodeStateToHash(state: PersistentGalaxyState, graph = false): string {
  const saved = persistent(state);
  if (graph && state.obs.filmDevice && state.obs.filmDevice !== 'telescope') {
    const { deviceId, focalLength_mm, framingCrop, sensorShortMm, digitalZoom, zoom, fovYDeg } = state.camera;
    saved.camera.scene = { ...saved.camera.scene, deviceId, focalLength_mm, framingCrop, sensorShortMm, digitalZoom, zoom, fovYDeg };
  }
  const bytes = new TextEncoder().encode(JSON.stringify({...(graph ? {...graphLink(state), camera:saved.camera} : saved), ...markWhole(state.params)}));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i] ?? 0);
  }
  return '#state=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Ignore retired observer foreground keys so older scenes can still be restored. */
export function parseGalaxyState(json: string): PersistentGalaxyState {
  const state = JSON.parse(json) as PersistentGalaxyState;
  if (state?.obs) restoreGraph(state);
  if (state?.obs) for (const key of ['enableMilkyWayStars', 'godRayStrength', 'exposureScale', 'dustStepsPerSlab', 'adaptationTimeSec']) Reflect.deleteProperty(state.obs, key);
  if (state?.obs?.drawn !== undefined) { const d = drawnOf(state.obs.drawn); if (d) state.obs.drawn = d; else delete state.obs.drawn; }
  if (state?.obs?.night !== undefined) { const n = nightOf(state.obs.night); if (n) state.obs.night = n; else delete state.obs.night; }
  if (state?.obs?.torch !== undefined) { const t = torchOf(state.obs.torch); if (t) state.obs.torch = t; else delete state.obs.torch; }
  if (state?.obs?.worldMap !== undefined) { const m = mapOver(state.obs.worldMap); if (m) state.obs.worldMap = m; else delete state.obs.worldMap; }
  if (state?.params) {
    const p = state.params;
    if (USE_GALAXY_POTENTIAL && p.pitchOffsetDeg === undefined && Number.isFinite(p.pitchDeg)) {
      p.pitchOffsetDeg = absolutePitchOffset(p);
    }
    for (const key of ['ovStar', 'ovStarDist', 'ovStarAngleDeg', 'photometricLit', 'boxyA4']) {
      Reflect.deleteProperty(state.params, key);
    }
  }
  if (state.camera && state.params && state.obs) {
    if (state.obs.redshiftZ) state.obs.distanceMpc = luminosityDistanceMpc(state.obs.redshiftZ);
    const saved = state.camera as CameraState | CameraStateV2;
    const v = 'anchor' in saved && saved.schema === 2 ? saved : migrateCameraV1(state.camera,state.params,state.obs);
    state.camera = restoreCamera(v);
    // A scale that follows from the galaxy is not written into it: the galaxy would count as another one and be made anew.
    const { kpcPerUnit: _written, ...own } = state.params; void _written;
    if (galaxyScale(own) === v.anchor.kpcPerUnit) delete state.params.kpcPerUnit; else state.params.kpcPerUnit = v.anchor.kpcPerUnit;
  }
  return state;
}

/** Decode state from a URL hash string (returns null if invalid/absent). */
export function decodeStateFromHash(hash: string): PersistentGalaxyState | null {
  if (!hash.startsWith('#state=')) return null;
  try {
    const b64 = hash.slice(7).split('&at=', 1)[0]!.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = parseGalaxyState(new TextDecoder().decode(bytes));
    // A link is a stranger's: what is no seed of a universe names the usual one, which is never written.
    if (parsed?.obs && (!isUniverse(parsed.obs.universeSeed) || parsed.obs.universeSeed === USUAL_UNIVERSE)) delete parsed.obs.universeSeed;
    if (parsed?.obs) setCommon(parsed.obs, commonIn(parsed.obs));
    return parsed?.version === 'galaxy-jepa-s0-v2' ||
      parsed?.version === 'galaxy-jepa-s0-v3' ||
      parsed?.version === 'galaxy-jepa-s0-v4' ||
      parsed?.version === 'galaxy-jepa-s0-v5'
      ? parsed
      : null;
  } catch {
    return null;
  }
}
