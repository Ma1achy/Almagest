import { failed, succeeded, type Result } from '../../../core/result';
import { PHYSICAL_CAMERA_PRESETS } from '../../run/config/physical-cameras.gen';
import { cameraFocalPx, cameraFovYDeg, type CameraState } from './flight/state';
import { exposureLimits, shutter } from './meter/exposure';

type CameraFault = { readonly kind: 'usage'; readonly say: string } | { readonly kind: 'part-not-in-yet'; readonly what: string };
type CameraReading = ReturnType<typeof projection> | {
  readonly device: string; readonly requestedS: number; readonly shutterS: number; readonly minS: number; readonly maxS: number; readonly missing: readonly string[];
};
interface CameraRequest {
  readonly args: readonly string[];
  readonly visit?: { camera(): CameraState; look(camera: CameraState): void };
}
const misused = (say: string): Result<never, CameraFault> => failed({ kind: 'usage', say });
const missing = ['Rendered exposure', 'Film development', 'Focus blur', 'Flash', 'Lens flare'];
const digitalPreset = (id: string): id is keyof typeof PHYSICAL_CAMERA_PRESETS => Object.hasOwn(PHYSICAL_CAMERA_PRESETS, id);

function projection(camera: CameraState) {
  return { focalPx: cameraFocalPx(camera), fovYDeg: cameraFovYDeg(camera), missing };
}

function visitFraming(camera: CameraState, physical: CameraState): CameraState {
  const navigation = { ...camera, focalLength_mm: undefined, sensorShortMm: undefined, framingCrop: undefined };
  const zoom = camera.mode === 'fly' ? camera.zoom : camera.zoom * cameraFocalPx(physical) / cameraFocalPx(navigation);
  return { ...navigation, zoom, fovYDeg: cameraFovYDeg(physical) };
}

export async function cameraVerb({ args, visit }: CameraRequest): Promise<Result<CameraReading, CameraFault>> {
  const [action, choice, size] = args;
  if (action === 'film') return failed({ kind: 'part-not-in-yet', what: 'film capture on the bare visit' });
  if (action === 'exposure') {
    const requestedS = Number(size);
    if (!choice || !digitalPreset(choice) || !(requestedS > 0 && Number.isFinite(requestedS))) {
      return misused('Give a camera preset and positive exposure in seconds.');
    }
    const device = PHYSICAL_CAMERA_PRESETS[choice];
    const limits = exposureLimits(device);
    return succeeded({ device: choice, requestedS, shutterS: shutter(device, requestedS), minS: limits.min, maxS: limits.max, missing });
  }
  if (!visit) return misused('Open a visit before reading or changing its camera.');
  const camera = visit.camera();
  if (action === 'read') return succeeded(projection(camera));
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
  return misused('Choose read, lens, film or exposure.');
}
