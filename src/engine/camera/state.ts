import { filmCamera } from '../film/camera';
import { finite3 } from '../../core/math/finite3';
import type { FilmId } from '../film/device';
import { makeDefaultObs } from '../../session/defaults';
import { cameraEye, cameraFocalPx, cameraFrame, cameraRotationMatrix, defaultCamera, mat3ToQuat, orbitRotationMatrix, TOO_SHORT, type CameraState } from '../../core/camera/state';
import { PHYSICAL_CAMERA_PRESETS } from '../config/physical-cameras.gen';
import { resolveCameraPresetForState } from './optics';
import { eyeNearby, galaxyScale } from '../../makers/galaxy/scene/units';
import { luminosityDistanceMpc } from '../../universe/time/scene-cosmology';
import type { ObsState, ProceduralGalaxyParams } from '../../makers/galaxy/types';

type XYZ = [number, number, number];
type Legacy = Partial<CameraState> & {persp?: number; autoPersp?: boolean};
export interface CameraStateV2 {
  schema: 2;
  anchor: {frame: 'galaxy'; kpcPerUnit: number};
  position_kpc: XYZ;
  pivot_kpc: XYZ | null;
  orientation: [number, number, number, number];
  device: keyof typeof PHYSICAL_CAMERA_PRESETS | FilmId;
  focalLength_mm: number;
  sensor: {width_mm: number; height_mm: number; pxW: number; pxH: number};
  projection: 'rectilinear';
  focusDistance_kpc: number | 'infinity';
  digitalCrop: {cx: number; cy: number; factor: number} | null;
  roll_rad: number;
  // Retain handedness and the orbit angles even at the coordinate poles.
  navigation: Pick<CameraState,'galacticLatitudeDeg'|'inclDeg'|'azDeg'|'paDeg'|'winding'|'baseScale256'|'flySpeed'|
    'aim'|'nearClip'|'freeZeroGFly'|'autoDistanceSpeed'|'flyVel'|'goToFlight'|'ownFraming'|'filmFocalMm'> & {
    /** In flight it frames nothing; kept for the way back into an orbit. */ zoom?: number};
  scene?: Partial<Pick<CameraState, 'deviceId'|'focalLength_mm'|'framingCrop'|'flyPos'|'panGal'|'orbitDistance'|'fovYDeg'|'zoom'|'digitalZoom'|'sensorShortMm'>>;
  framingCrop: number;
}

export function instrumentFor(o: ObsState) {
  return PHYSICAL_CAMERA_PRESETS[resolveCameraPresetForState(o.cameraPreset,o.viewSurveyMode,
    o.surveyPreset,undefined,o.telescopeOptics)];
}

export function angularDistanceKpc(o: ObsState) {
  return 1000 * (o.redshiftZ ? luminosityDistanceMpc(o.redshiftZ) : o.distanceMpc ?? 0) / (1+(o.redshiftZ ?? 0))**2;
}

const scale = (v: XYZ, k: number) => v.map(x => x*k) as XYZ;

// Legacy scenes have no detector dimensions. Use a viewport-sized sensor
// at the device pitch. Fields wider than that patch represent a mosaic.
// The physical field stays fixed when rendering at a different resolution.
export function migrateCameraV1(input: Legacy, params: ProceduralGalaxyParams, obs: ObsState): CameraStateV2 {
  const c = {...defaultCamera(), ...input};
  const k = galaxyScale(params);
  const fly = c.mode === 'fly';
  const d = c.orbitDistance ?? (input.persp ? 1/Math.abs(input.persp) : (angularDistanceKpc(obs) || angularDistanceKpc(makeDefaultObs()))/k);
  const eye = cameraEye({...c,orbitDistance:d});
  const device = instrumentFor(obs);
  const stock = obs.filmDevice && obs.filmDevice !== 'telescope' ? obs.filmDevice : undefined;
  const film = stock && filmCamera(c,stock,obs.filmCrop,obs.filmPresentation);
  const alexa = device.presetId === 'alexa65';
  const pitch = alexa ? Math.min(54.12/c.width,25.58/c.height) : device.pixelSizeUm / 1000;
  const fpx = cameraFocalPx(c,d);
  // A wide fly view of a fixed instrument is a mosaic. Shrinking the
  // telescope to fit the viewport would saturate each well with sky alone.
  const f = device.presetId === 'ideal_space' ? fpx*pitch : device.focalLengthM*1000;
  const focalLength_mm = film?.focalLength_mm ?? (c.deviceId === device.presetId && c.focalLength_mm ? c.focalLength_mm : f);
  const framingCrop = film?.framingCrop ?? (c.deviceId === device.presetId && c.framingCrop ? c.framingCrop : alexa ? 1 : fpx*pitch/focalLength_mm);
  const factor = framingCrop * (film ? 1 : c.digitalZoom ?? 1);
  const pitchMm = film ? film.sensorShortMm! / Math.min(c.width,c.height) : alexa ? pitch : focalLength_mm * framingCrop / fpx;
  const {galacticLatitudeDeg,inclDeg,azDeg,paDeg,winding,baseScale256,flySpeed,nearClip,freeZeroGFly,autoDistanceSpeed,flyVel,goToFlight,ownFraming,filmFocalMm,zoom} = c;
  return {
    schema:2, anchor:{frame:'galaxy',kpcPerUnit:k}, position_kpc:scale(eye,k),
    pivot_kpc:fly ? null : scale(c.panGal,k),
    orientation:fly ? c.flyQuat! : mat3ToQuat(orbitRotationMatrix({...c,winding:1})),
    device:stock ?? device.presetId, focalLength_mm,
    sensor:{width_mm:c.width*pitchMm,height_mm:c.height*pitchMm,pxW:c.width,pxH:c.height},
    projection:'rectilinear', focusDistance_kpc:fly ? 'infinity' : d*k,
    digitalCrop:factor === 1 ? null : {cx:.5,cy:.5,factor}, framingCrop,
    roll_rad:fly ? c.flyBankRad ?? 0 : paDeg*Math.PI/180,
    scene:{panGal:c.panGal,flyPos:c.flyPos,orbitDistance:c.orbitDistance,
      ...!film && {fovYDeg:c.fovYDeg,zoom:c.zoom,digitalZoom:c.digitalZoom,sensorShortMm:c.sensorShortMm}},
    navigation:{aim:finite3(c.aim) ? [...c.aim] : undefined,galacticLatitudeDeg,inclDeg,azDeg,paDeg,winding,baseScale256,flySpeed,nearClip,freeZeroGFly,autoDistanceSpeed,flyVel,goToFlight,ownFraming,filmFocalMm,...(fly ? {zoom} : {})},
  };
}

export function restoreCamera(v: CameraStateV2): CameraState {
  const {pxW,pxH,height_mm} = v.sensor;
  const k = v.anchor.kpcPerUnit;
  const crop = v.framingCrop ?? 1;
  const fpx = v.focalLength_mm * pxH / height_mm * crop;
  if (![k,fpx,pxW,pxH,crop].every(x => x > 0 && Number.isFinite(x))) throw new RangeError('Invalid camera geometry');
  const c: CameraState = {...defaultCamera(pxW,pxH),...v.navigation,schema:2,
    sensorShortMm:Math.min(v.sensor.width_mm,height_mm),deviceId:v.device,focalLength_mm:v.focalLength_mm,
    framingCrop:crop,digitalZoom:(v.digitalCrop?.factor ?? 1)/crop};
  if (finite3(c.aim)) c.aim = [...c.aim];
  else delete c.aim;
  const exact = v.scene;
  if (exact?.deviceId) {
    c.deviceId = exact.deviceId;
    c.focalLength_mm = exact.focalLength_mm;
    c.framingCrop = exact.framingCrop;
  }
  if (v.pivot_kpc === null) {
    return {...c,mode:'fly',flyPos:exact?.flyPos ?? scale(v.position_kpc,1/k),flyQuat:v.orientation,flyBankRad:v.roll_rad,
      panGal:exact?.panGal ?? c.panGal, digitalZoom:exact?.digitalZoom ?? c.digitalZoom,
      sensorShortMm:exact?.sensorShortMm ?? c.sensorShortMm, fovYDeg:exact?.fovYDeg ?? 360/Math.PI*Math.atan(pxH/(2*fpx))};
  }
  const panGal = exact?.panGal ?? scale(v.pivot_kpc,1/k);
  const orbitDistance = typeof v.focusDistance_kpc === 'number' ? v.focusDistance_kpc/k :
    Math.hypot(...v.position_kpc.map((x,i) => x/k-panGal[i]!));
  if (!(orbitDistance > 0 && Number.isFinite(orbitDistance))) throw new RangeError('Invalid orbit distance');
  return {...c,mode:'orbit',panGal,orbitDistance:exact?.orbitDistance ?? orbitDistance,
    flyPos:exact?.flyPos ?? c.flyPos, fovYDeg:exact?.fovYDeg ?? c.fovYDeg,
    sensorShortMm:exact?.sensorShortMm ?? c.sensorShortMm,digitalZoom:exact?.digitalZoom ?? c.digitalZoom,
    zoom:exact?.zoom ?? fpx/(orbitDistance*c.baseScale256*Math.min(pxW,pxH)/256)};
}

export function bindCamera(c: CameraState, p: ProceduralGalaxyParams, o: ObsState) {
  // A device never moves the eye. It may change the angle of view, and that goes again when the device is put down.
  const next=instrumentFor(o).presetId, from=c.deviceId, change=!!from && from!==next, distant=c.orbitDistance ?? angularDistanceKpc(o)/galaxyScale(p);
  if (change && c.ownFraming) {
    // Whoever has zoomed since keeps what they see.
    if (Math.abs(framing(c,distant)/c.ownFraming.set-1)<1e-9) { frameTo(c,c.ownFraming.was,distant); c.digitalZoom=c.ownFraming.digital; }
    delete c.ownFraming;
  }
  const was=framing(c,distant), digital=c.digitalZoom ?? 1;
  // On the initial pointing a six-arcsecond beam leaves only a handful
  // of independent samples across the target. Fit a wider mosaic on
  // device changes only, preserving manual zoom and existing links.
  if (change && (o.surveyStretch || o.exposureProgram) && c.zoom===.68 && ['herschel_pacs_phot','herschel_spire_phot','spitzer_mips24','wise'].includes(next))
    frameTo(c,was*.22/.68,distant);
  // Rebind from the legacy frame only at an import or device boundary.
  // Retain the telescope framing in the navigation state. The fixed film
  // gate is applied at draw, pick and serialisation time.
  const legacy = {...c,deviceId:undefined,sensorShortMm:undefined};
  const v = migrateCameraV1(legacy, p, {...o,filmDevice:undefined});
  if (v.device==='alexa65') {
    // Where its own lens would make a dot of what was in view, one as long as is needed for that.
    const needed=was*digital*Math.min(v.sensor.width_mm,v.sensor.height_mm);
    if (change && needed>TOO_SHORT*v.focalLength_mm) v.focalLength_mm=needed;
    c.digitalZoom=1;
    c.fovYDeg=360/Math.PI*Math.atan(v.sensor.height_mm/(2*v.focalLength_mm));
    if (v.pivot_kpc) c.zoom=restoreCamera({...v,scene:undefined}).zoom;
  }
  c.schema = 2;
  c.sensorShortMm = Math.min(v.sensor.width_mm,v.sensor.height_mm);
  c.deviceId = v.device;
  c.focalLength_mm = v.focalLength_mm;
  c.framingCrop = v.framingCrop;
  c.digitalZoom ??= 1;
  c.orbitDistance = typeof v.focusDistance_kpc === 'number' ? v.focusDistance_kpc/v.anchor.kpcPerUnit : undefined;

  if (change && Math.abs(framing(c)/was-1)>1e-9) c.ownFraming={was,digital,set:framing(c)};

  Reflect.deleteProperty(c,'persp');
  Reflect.deleteProperty(c,'autoPersp');
}
/** Focal length over the short side of the picture: the angle of view, whatever the size of the window. */
const framing=(c: CameraState, distance?: number)=>cameraFocalPx(c,distance)/Math.min(c.width,c.height);
function frameTo(c: CameraState, to: number, distance: number) {
  const fpx=to*Math.min(c.width,c.height);
  c.zoom*=to/framing(c,distance); c.fovYDeg=360/Math.PI*Math.atan(c.height/(2*fpx));
  c.focalLength_mm=c.sensorShortMm=undefined;
}

export function placeTarget(c: CameraState, p: ProceduralGalaxyParams, o: ObsState) {
  const next = angularDistanceKpc(o) / galaxyScale(p);
  if (c.mode==='fly') {
    // An eye in the galaxy has its own place: the distance it would be observed from does not move it.
    if (eyeNearby(p,c,o)) return;
    const {eye,axial}=cameraFrame(c);
    const r=cameraRotationMatrix(c);
    c.flyPos=eye.map((x,i)=>x+(next-axial)*r[6+i]!) as XYZ;
    return;
  }
  if (c.orbitDistance) c.zoom *= c.orbitDistance / next;
  c.orbitDistance = next;
}
