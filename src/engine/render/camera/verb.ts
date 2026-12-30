import { failed, succeeded, type Result } from '../../../core/result';
import { PHYSICAL_CAMERA_PRESETS } from '../../run/config/physical-cameras.gen';
import { depthOfFieldRangeM, focusBreathingScale, signedCircleOfConfusionMm } from './capture/focus';
import { surfaceCoatingReflectance, traceLensGhosts } from './capture/flare';
import { DEFAULT_VISIBLE_BANDS } from './capture/input';
import { summarizeCameraCapture } from './capture/meter';
import { builtInInstrumentRecords, LENS_DESIGNS, listInstrumentRecords, resolveInstrumentRecord } from './capture/presets';
import { cameraFocalPx, cameraFovYDeg, type CameraState } from './flight/state';
import { eyeFrom, inspectEye } from './lens/eye/inspect';
import { CALM_EYE, humanEye, PUPILS, type EyeRecord, type EyeState, type PupilName } from './lens/eye/record';
import { glarePerSr, pupilDiameterMm } from './lens/eye/vision';
import { AUTOMATIC, pageInstrument, pageInstruments } from './instruments';
import { traceParaxialLens } from './lens/paraxial';
import { LENS_PRESCRIPTIONS } from './lens/tables';
import { exposureLimits, shutter } from './meter/exposure';
import { eyeColourSense } from './picture-layout';

type CameraFault = { readonly kind: 'usage'; readonly say: string } | { readonly kind: 'part-not-in-yet'; readonly what: string };
interface CameraVisit { camera(): CameraState; look(camera: CameraState): void; seenThrough?(): object | undefined }
interface CameraRequest {
  readonly args: readonly string[];
  readonly seed?: number;
  readonly visit?: CameraVisit;
}
const misused = (say: string): Result<never, CameraFault> => failed({ kind: 'usage', say });
const missingLive = ['Rendered exposure'];
const digitalPreset = (id: string): id is keyof typeof PHYSICAL_CAMERA_PRESETS => Object.hasOwn(PHYSICAL_CAMERA_PRESETS, id);

function projection(camera: CameraState) {
  return { focalPx: cameraFocalPx(camera), fovYDeg: cameraFovYDeg(camera), missing: missingLive };
}

function visitFraming(camera: CameraState, physical: CameraState): CameraState {
  const navigation = { ...camera, focalLength_mm: undefined, sensorShortMm: undefined, framingCrop: undefined };
  const zoom = camera.mode === 'fly' ? camera.zoom : (camera.zoom * cameraFocalPx(physical)) / cameraFocalPx(navigation);
  return { ...navigation, zoom, fovYDeg: cameraFovYDeg(physical) };
}

async function choose(visit: CameraVisit, id: string): Promise<Result<unknown, CameraFault>> {
  const found = await pageInstrument(id);
  if (!found) return misused(`There is no camera named '${id}'. Try ${(await pageInstruments()).map(one => one.id).join(', ')}.`);
  const seen = { ...visit.camera(), instrument: found.id === AUTOMATIC ? undefined : found.id };
  visit.look(seen);
  return succeeded({ instrument: found.id, name: found.name });
}

const isPupil = (name: string): name is PupilName => Object.hasOwn(PUPILS, name);
const withinShare = (value: number) => value >= 0 && value <= 1;

function eyeVerb([choice = 'inspect', size, third, fourth]: readonly string[], seed: number): Result<unknown, CameraFault> {
  const eye = humanEye(seed);
  const answer = (record: EyeRecord, state: Partial<EyeState>, luminance = 0.05, outline = false) => succeeded(inspectEye(record, { ...CALM_EYE, ...state }, luminance, outline));
  switch (choice) {
    case 'inspect': case 'pupil-view': {
      const luminance = Number(size ?? '0.05');
      return luminance > 0 && Number.isFinite(luminance) ? answer(eye, {}, luminance, choice === 'pupil-view') : misused('Give a positive adapting luminance in cd/m^2.');
    }
    case 'squint': {
      const squint = Number(size ?? '0.5'), luminance = Number(third ?? '0.05');
      return withinShare(squint) && luminance > 0 ? answer(eye, { squint }, luminance) : misused('Give a squint value from 0 (open) to 1 (nearly shut).');
    }
    case 'blink': {
      if (size === 'on') return answer(eye, { blinks: true });
      const shut = size === 'off' ? 0 : Number(size ?? '0');
      return withinShare(shut) ? answer(eye, { shut }) : misused('Give blink amount 0..1, or on/off.');
    }
    case 'gaze': {
      const gazeUpDeg = Number(size ?? '0');
      return Math.abs(gazeUpDeg) <= 45 ? answer(eye, { gazeUpDeg }) : misused('Give how far the eye looks up, -45 to 45 degrees.');
    }
    case 'age': {
      const ageYears = Number(size ?? '28'), pigment = Number(third ?? String(eye.pigment));
      if (!(ageYears >= 5 && ageYears <= 110)) return misused('Give an age in years from 5 to 110.');
      return pigment >= 0 && pigment <= 1.5 ? answer({ ...eye, ageYears, pigment }, {}) : misused('Give eye pigment from 0 (dark) to 1.2 (light blue).');
    }
    case 'lashes': {
      const squint = Number(third ?? '0.45');
      if (!withinShare(squint)) return misused('Give optional squint in [0, 1].');
      return answer(size === 'off' ? { ...eye, lids: eye.lids.map(({ lashes: _, ...lid }) => lid) } : eye, { squint });
    }
    case 'pupil': {
      const pupilMm = Number(size ?? '5'), shape = third ?? 'round';
      if (!(pupilMm >= 1.5 && pupilMm <= 20)) return misused('Give a pupil diameter in mm from 1.5 to 20.');
      if (!isPupil(shape)) return misused(`Choose a pupil: ${Object.keys(PUPILS).join(', ')}.`);
      return succeeded({
        ...inspectEye({ ...eye, pupilMm, pupil: PUPILS[shape] }, CALM_EYE, 0.05, false),
        nightPupilMm: pupilDiameterMm(0.01, eye.ageYears), dayPupilMm: pupilDiameterMm(3000, eye.ageYears),
        glareAge30Deg10: glarePerSr(10, 30, eye.pigment), glareAge70Deg10: glarePerSr(10, 70, eye.pigment),
      });
    }
    case 'adapt': {
      const from = Number(size ?? '0.01'), to = Number(third ?? '12000'), speed = Number(fourth ?? '1');
      if (!(from > 0 && to > 0 && speed > 0 && speed <= 1000)) return misused('Give the light before and after in cd/m^2, and the speed of getting used to it: 1 is true time, up to 1000.');
      const { rodShare } = eyeColourSense(builtInInstrumentRecords().eye!), field = (cdM2: number) => ({ fieldCdM2: cdM2, usualCdM2: cdM2, rodShare, lamps: [] });
      return succeeded(eyeFrom(eye, field(from), field(to), speed));
    }
    default: return misused('Choose eye inspect, pupil-view, squint, blink, gaze, age, lashes, pupil or adapt.');
  }
}

export async function cameraVerb({ args, seed = 1, visit }: CameraRequest): Promise<Result<unknown, CameraFault>> {
  const [action, choice, size, third, fourth] = args;
  if (action === 'film') {
    if (!choice) return misused('Give a film, as in camera film portra400, or choose it for the page with camera portra400.');
    const record = resolveInstrumentRecord(choice);
    if (!record || record.medium.kind !== 'film') {
      return misused(`Unknown film preset '${choice}'. Try portra400, cinestill800t, trix400, sx70 or plate-iiia-j.`);
    }
    return succeeded({
      id: record.id,
      name: record.name,
      stockId: record.medium.stockId,
      process: record.medium.process,
      iso: record.medium.iso,
      formatMm: record.medium.formatMm,
      kelvin: record.medium.kelvin,
      instant: record.medium.process === 'instant',
      missing: missingLive,
    });
  }
  if (action === 'exposure') {
    const requestedS = Number(size);
    if (!choice || !digitalPreset(choice) || !(requestedS > 0 && Number.isFinite(requestedS))) {
      return misused('Give a camera preset and positive exposure in seconds.');
    }
    const device = PHYSICAL_CAMERA_PRESETS[choice];
    const limits = exposureLimits(device);
    return succeeded({ device: choice, requestedS, shutterS: shutter(device, requestedS), minS: limits.min, maxS: limits.max, missing: missingLive });
  }
  if (action === 'presets') {
    return succeeded({
      page: await pageInstruments(),
      instruments: listInstrumentRecords(),
      lenses: Object.values(LENS_DESIGNS).map(l => {
        const pres = LENS_PRESCRIPTIONS[l.id];
        const parax = pres ? traceParaxialLens(pres.surfaces) : null;
        return {
          id: l.id,
          name: l.name,
          focalLengthMm: l.focalLengthMm,
          fNumberRange: l.fNumberRange,
          surfaces: l.surfaces.length,
          ...(parax ? { paraxialEflMm: Number(parax.effectiveFocalLengthMm.toFixed(2)), paraxialWideOpenF: Number(parax.wideOpenFNumber.toFixed(2)), obstructionRatio: Number(parax.obstructionRatio.toFixed(3)) } : {}),
        };
      }),
    });
  }
  if (action === 'eye' && !choice && visit) return choose(visit, 'eye');
  if (action === 'eye') return eyeVerb(args.slice(1), seed);
  if (action === 'focus') {
    const focusM = choice === 'infinity' ? Infinity : Number(choice ?? '5');
    const focalMm = Number(size ?? '50');
    const fNumber = Number(third ?? '2.0');
    const depthM = fourth === 'infinity' ? Infinity : fourth !== undefined ? Number(fourth) : Infinity;
    if (!(focusM > 0) || !(focalMm > 0 && Number.isFinite(focalMm)) || !(fNumber > 0 && Number.isFinite(fNumber)) || !(depthM > 0)) {
      return misused('Give focus distance (m or infinity), focal length (mm), f-number, and optional subject depth (m).');
    }
    const dof = depthOfFieldRangeM(focusM, focalMm, fNumber);
    return succeeded({
      focusDistanceM: focusM,
      focalLengthMm: focalMm,
      fNumber,
      subjectDepthM: depthM,
      circleOfConfusionMm: signedCircleOfConfusionMm(depthM, focusM, focalMm, fNumber),
      hyperfocalDistanceM: dof.hyperfocalM,
      nearSharpM: dof.nearM,
      farSharpM: dof.farM,
      breathingScale: focusBreathingScale(focusM, focalMm, 1),
    });
  }
  if (action === 'flare') {
    const lensId = choice ?? 'double-gauss-50';
    const lens = LENS_DESIGNS[lensId];
    if (!lens) return misused(`Unknown lens '${lensId}'. Choose one of ${Object.keys(LENS_DESIGNS).join(', ')}.`);
    const fNumber = Number(size ?? lens.fNumberRange[0]);
    if (!(fNumber > 0 && Number.isFinite(fNumber))) return misused('Give a positive f-number.');
    const ghosts = traceLensGhosts(lens, fNumber, DEFAULT_VISIBLE_BANDS);
    const firstSurface = lens.surfaces[0];
    const reflectance = firstSurface
      ? DEFAULT_VISIBLE_BANDS.map(band => surfaceCoatingReflectance(firstSurface.coating, firstSurface.glassIndex, band.wavelengthUm * 1000))
      : [0, 0, 0];
    return succeeded({ lensId: lens.id, name: lens.name, surfaceCount: lens.surfaces.length, ghostCount: ghosts.length, firstSurfaceReflectance: reflectance, ghosts });
  }
  if (action === 'flash') {
    const guideNumberM = Number(choice ?? '20');
    const distanceM = Number(size ?? '4');
    const power = Number(third ?? '1');
    if (!(guideNumberM > 0 && Number.isFinite(guideNumberM)) || !(distanceM > 0 && Number.isFinite(distanceM)) || !(power > 0 && power <= 1)) {
      return misused('Give guide number in metres, distance in metres and optional power fraction in (0, 1].');
    }
    const effectiveGnM = guideNumberM * Math.sqrt(power);
    return succeeded({ guideNumberM, distanceM, power, recommendedFNumberAtIso100: effectiveGnM / distanceM, integratedCdSM2At18Pct: (12.5 / 100) * (effectiveGnM * effectiveGnM) / (distanceM * distanceM) });
  }
  if (action === 'why') {
    const id = choice ?? 'camera50';
    const record = resolveInstrumentRecord(id);
    if (!record) return misused(`Unknown instrument '${id}'. Run camera presets to list records.`);
    return succeeded({
      id: record.id,
      name: record.name,
      family: record.family,
      causes: {
        focus: `Surface-traced lens ${record.lens.focalLengthMm} mm, breathing=${record.lens.breathing.toFixed(2)}, swirl=${record.lens.swirl.toFixed(2)}, catEye=${Boolean(record.lens.catEye)}`,
        spikes: record.pupil ? `Pupil ${record.pupil.apertureShape} D=${record.pupil.apertureDiameterM} m, vanes=${record.pupil.spiderVanes.length}` : 'None (no telescope struts)',
        starburst: record.lens.blades ? `${record.lens.blades.count} curved/jittered blades (14-wavelength Fraunhofer diffraction)` : 'None (circular aperture)',
        flare: record.lens.surfaces.length ? `${record.lens.surfaces.length} optical surfaces (ray-traced multi-bounce caustics & Macleod thin-film coatings)` : 'None (ideal lens)',
        medium: record.medium.kind === 'film' ? `Film ${record.medium.stockId} (${record.medium.process}, ISO ${record.medium.iso})` : record.medium.kind === 'eye' ? 'Human eye (Zernike wave, Thibos dispersion, lids, Fresnel lashes, CIE glare, Purkinje shift)' : `Digital ${record.medium.architecture} (well=${record.medium.fullWellElectrons} e-)`,
        ...(record.medium.kind === 'digital' ? { sensorSources: record.medium.sources } : {}),
        tone: record.tone.kind,
      },
    });
  }
  if (action === 'doctor') {
    return succeeded({
      processorChain: 'healthy',
      instrumentCount: listInstrumentRecords().length,
      lensDesigns: Object.keys(LENS_DESIGNS).length,
      liveGpuFrame: 'camera NAME',
      says: 'Every instrument record can be chosen for the page with camera NAME; its code is loaded then.',
    });
  }
  if (action === 'capture') {
    const id = choice ?? 'camera50';
    const record = resolveInstrumentRecord(id);
    if (!record) return misused(`Unknown instrument '${id}'. Run camera presets to list records.`);
    const focusM = size === 'infinity' ? Infinity : size !== undefined ? Number(size) : record.focus.focusDistanceM;
    const exposureS = third !== undefined ? Number(third) : record.exposure.exposureS;
    if (!(focusM > 0) || !(exposureS > 0 && Number.isFinite(exposureS))) {
      return misused('Give optional focus distance in metres (or infinity) and positive exposure seconds.');
    }
    const width = 32, height = 16;
    const radiance = new Float32Array(width * height * 3).fill(0.02);
    const depthM = new Float32Array(width * height).fill(100);
    radiance[(8 * width + 8) * 3] = 2.0;
    depthM[8 * width + 8] = 2;
    radiance[(8 * width + 24) * 3 + 2] = 2.0;
    depthM[8 * width + 24] = 100;
    const tuned = { ...record, focus: { ...record.focus, focusDistanceM: focusM }, exposure: { ...record.exposure, exposureS } };
    const result = summarizeCameraCapture({ width, height, bands: DEFAULT_VISIBLE_BANDS, radiance, depthM, pixelScaleArcsec: 60, seed }, tuned);
    if (!result.ok) {
      return result.error.kind === 'part-not-in-yet'
        ? failed(result.error)
        : misused(result.error.kind === 'outside-law' ? result.error.says : result.error.why);
    }
    return succeeded({
      instrumentId: result.value.instrumentId,
      instrumentName: result.value.instrumentName,
      metered: result.value.metered,
      stats: result.value.stats,
      missing: missingLive,
    });
  }

  if (!visit) return misused('Open a visit before reading or changing its camera.');
  const camera = visit.camera();
  if (action === 'read') return succeeded({ instrument: camera.instrument ?? AUTOMATIC, ...projection(camera), ...visit.seenThrough?.() });
  if (action === 'lens') {
    const focalLengthMm = Number(choice), sensorShortMm = Number(size);
    const physical = { ...camera, focalLength_mm: focalLengthMm, sensorShortMm, framingCrop: 1 };
    const focalPx = cameraFocalPx(physical);
    const fovYDeg = cameraFovYDeg(physical);
    if (!(focalLengthMm > 0 && sensorShortMm > 0 && Number.isFinite(focalLengthMm) && Number.isFinite(sensorShortMm) &&
      Number.isFinite(focalPx) && fovYDeg > 0 && fovYDeg < 180)) return misused('Give a positive focal length and sensor short edge in millimetres.');
    const framed = visitFraming(camera, physical);
    visit.look(framed);
    return succeeded({ ...projection(framed), focalLengthMm, sensorShortMm });
  }
  if (action && args.length === 1) return choose(visit, action);
  return misused('Choose read, lens, film, exposure, focus, flare, flash, eye, presets, capture, why, doctor or the name of a camera.');
}
