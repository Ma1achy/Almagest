import { PHYSICAL_CAMERA_PRESETS, REGISTERED_BANDS } from '../generated/config';
import { ARCSEC_PER_RAD, galaxyScale, renderGrid, SCENE_RD } from '../scene/units';
import { cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';
import type { ObsState, ProceduralGalaxyParams } from '../types';
import { computeCameraPixelScaleArcsec, evaluateDetectorElectronsAndSnr, type PhysicalCameraConfig } from '../camera-optics';

// Driver et al. 2016, Table 2, extrapolated integrated galaxy light.
// Wavelength (µm), νIν (nW/m²/sr). Interpolate between filters, not RGB slots.
const light = [
  [.153,1.45], [.225,3.15], [.356,4.03], [.470,5.36], [.618,7.47], [.749,9.55],
  [.895,10.15], [1.021,10.44], [1.252,10.38], [1.643,10.12], [2.15,8.72],
  [3.544,5.17], [4.487,3.60], [7.841,2.45], [23.675,3.01], [70.89,6.90],
] as const;
const srPerArcsec2 = (Math.PI / 648000) ** 2;
const ab = (mag: number) => 10 ** ((22.5 - mag) / 2.5);
export function extragalactic(um: number) {
  let intensity: number = light[0][1];
  for (let i = 1; i < light.length; i++) {
    const [a, lo] = light[i - 1]!, [b, hi] = light[i]!;
    if (um <= a) break;
    intensity = lo + (hi - lo) * Math.min(1, (um - a) / (b - a));
  }
  return intensity * 1e-9 * um / 2.99792458e14 * srPerArcsec2 / 3.631e-32;
}

// Planck Bν in nMgy/arcsec². Temperatures, emissivities and colour proxies
// below are illustrative, not fitted observatory throughput/background curves.
function planck(um: number, kelvin: number) {
  const nu = 2.99792458e14 / um;
  return 2 * 6.62607015e-34 * nu ** 3 / 299792458 ** 2 /
    Math.expm1(14387.77 / (um * kelvin)) * srPerArcsec2 / 3.631e-32;
}

export function skyComponents(id: PhysicalCameraConfig['presetId'], um: number, latitude: number,
  location: ObsState['observerLocation'], localR = 0) {
  const ground = PHYSICAL_CAMERA_PRESETS[id].seeingFwhmArcsec > 0;
  const earth = location === 'earth' || (location !== 'in_situ' && id !== 'ideal_space');
  // ACS Handbook §9.4 high/low V endpoints. Assume fixed elongation and V ≈ AB.
  const zodiacal = earth ? ab(22.1 + 1.2 * Math.abs(Math.sin(latitude * Math.PI / 180))) *
    (planck(um, 5772) / planck(.55, 5772) + 1e-7 * planck(um, 270)) : 0;
  const ebl = extragalactic(um);
  // Anchor the total at typical r sky, removing the average external light first.
  // SDSS DR7 r quartiles 20.70–21.03. No lunar or airmass inputs in this scene.
  const airglow = earth && ground ? (ab(PHYSICAL_CAMERA_PRESETS[id].skyMagArcsec2) -
    ab(22.7) * planck(.618, 5772) / planck(.55, 5772) - extragalactic(.618)) : 0;
  const thermal = id === 'jwst_miri' ? .04 * planck(um, 48) : 0;
  const galactic = localR * planck(um, 4800) / planck(.618, 4800);
  return { ebl, zodiacal, airglow, thermal, galactic, total: ebl + zodiacal + airglow + thermal + galactic };
}

// Only replace the missing foreground between the entrance pupil and the near
// clip. Beyond it, the optical buffer already contains the actual stellar field.
// Approximate the procedural disc and bulge by a double exponential and a
// flattened Gaussian. M_sun,r ≈ 4.65 AB as in the source flux LUT.
export function localForeground(p: ProceduralGalaxyParams, camera: CameraState) {
  if (!camera.flyPos || camera.mode !== 'fly' || p.subjectMode === 'star' || p.subjectMode === 'artefact') return 0;
  const r = cameraRotationMatrix(camera);
  const dz = (camera.nearClip ?? .012) / 8;
  const h = Math.max(.01, p.thick), q = Math.max(.1, p.bulgeFlat);
  const s = Math.max(.06, p.bulgeSize) / Math.sqrt(2 * Math.LN2);
  let column = 0;
  for (let i = 0; i < 8; i++) {
    const d = (i + .5) * dz;
    const x = camera.flyPos[0] - d * r[6]!, y = camera.flyPos[1] - d * r[7]!, z = camera.flyPos[2] - d * r[8]!;
    const disc = Math.exp(-Math.hypot(x,y)/SCENE_RD - Math.abs(z)/h) / (4*Math.PI*h*SCENE_RD**2);
    const bulge = Math.exp(-.5*(x*x+y*y+(z/q)**2)/s**2) / ((2*Math.PI)**1.5 * q*s**3);
    column += dz * ((1-p.bulge)*disc + p.bulge*bulge);
  }
  return column * p.intrinsicLum1e6LsunR * 1e6 / (1000*galaxyScale(p))**2 * ab(4.65 + 21.572);
}

// The virtual pupil tracks the render grid (CAMERA_SPEC §5). Integrate
// 4096 independent 300 s photon counts analytically in one Poisson draw.
// An explicit shutter setting specifies the actual total per exposure.
export function idealCamera(cam: PhysicalCameraConfig, obs: ObsState, pixelArcsec: number): PhysicalCameraConfig {
  const focalPx = ARCSEC_PER_RAD / pixelArcsec;
  return {
    ...cam,
    stackCount: obs.stackCount ?? cam.stackCount,
    skyMagArcsec2: obs.skyMagArcsec2 ?? cam.skyMagArcsec2,
    focalLengthM: focalPx * cam.pixelSizeUm * 1e-6,
    apertureDiameterM: obs.apertureDiameterM ?? 10 * .78e-6 * focalPx,
    exposureTimeSec: obs.exposureTimeSec ?? 4096 * PHYSICAL_CAMERA_PRESETS.ideal_space.exposureTimeSec,
  };
}

export function detectorUniforms(out: Float32Array, cam: PhysicalCameraConfig, obs: ObsState,
  camera: CameraState, params: ProceduralGalaxyParams, bands: readonly number[], frame: number) {
  const scale = computeCameraPixelScaleArcsec(cam);
  const n = Math.max(1, Math.round(cam.stackCount));
  const rotation = cameraRotationMatrix(camera);
  // In the absence of astrometry, use the world equator as the ecliptic.
  const latitude = obs.eclipticLatitudeDeg ?? Math.asin(Math.max(-1, Math.min(1,-rotation[8]!))) * 180 / Math.PI;
  const local = localForeground(params, camera);
  for (const b of [0,1,2] as const) {
    const sky = skyComponents(cam.presetId, bands[b]!, latitude, obs.observerLocation, local);
    const band = obs.surveyPreset === 'custom_lambda' ? undefined :
      REGISTERED_BANDS.find(f => f.id === obs.bandIds[b] && f.instrument === cam.instrument);
    const measured = obs.observerLocation === 'in_situ' ? undefined : band?.skyMagArcsec2;
    // A measured band background already includes the observatory sky.
    // Only the camera's missing near-clip column is additional.
    const surface = measured == null ? sky.total : ab(measured) + sky.galactic;
    const budget = evaluateDetectorElectronsAndSnr({...cam, stackCount: 1,
      darkCurrentEPerSec: band?.darkCurrentEPerSec ?? cam.darkCurrentEPerSec,
      skyMagArcsec2: obs.skyMagArcsec2 ?? 22.5 - 2.5*Math.log10(surface)},
      1, b, 1, band?.zeroPoint);
    out[16+b] = budget.signalElectrons;
    out[20+b] = budget.skyElectronsPerPx + budget.darkElectronsPerPx;
  }
  // Zero well selects Poisson event counting, bypassing charge storage and ADC.
  out[19] = cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? 0 : cam.fullWellElectrons;
  out[23] = cam.readNoiseElectrons;
  // pixel_flux returns a mean. Convert it to integrated native flux once.
  out[4] = Number(cam.presetId === 'ideal_space');
  const pitch = out[4] ? 1 : scale / renderGrid(params, camera, obs).pixelScaleArcsec;
  out.set([pitch, pitch ** 2, cam.gainEPerAdu, n], 24);
  new Uint32Array(out.buffer, out.byteOffset)[32] = frame;
  out[33] = cam.darkCurrentEPerSec * cam.exposureTimeSec;
}
