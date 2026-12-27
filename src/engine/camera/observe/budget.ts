import { PHYSICAL_CAMERA_PRESETS } from '../../config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../../makers/galaxy/spectrum/bands.gen';
import {cameraEye,cameraRotationMatrix,type CameraState} from '../../../core/camera/state';
import type {ObsState} from '../../../makers/galaxy/types';
import {bandCamera} from '../telescope/pass';
import { nuOfUm, thermal } from '../../../core/light/spectrum-domain';
import {computeCameraPixelScaleArcsec, evaluateDetectorElectronsAndSnr,type PhysicalCameraConfig} from '../optics';
// Driver et al. 2016, Table 2, extrapolated integrated galaxy light.
// Wavelength (µm), νIν (nW/m²/sr). Interpolate between filters, not RGB slots.
const light = [
  [.153,1.45], [.225,3.15], [.356,4.03], [.470,5.36], [.618,7.47], [.749,9.55],
  [.895,10.15], [1.021,10.44], [1.252,10.38], [1.643,10.12], [2.15,8.72],
  [3.544,5.17], [4.487,3.60], [7.841,2.45], [23.675,3.01], [70.89,6.90],
] as const;
const srPerArcsec2 = (Math.PI / 648000) ** 2;
export const ab = (mag: number) => 10 ** ((22.5 - mag) / 2.5);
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
const planck = (um: number, kelvin: number) => 1e-3 * thermal(nuOfUm(um), kelvin) * srPerArcsec2 / 3.631e-32;

export function skyComponents(id: PhysicalCameraConfig['presetId'], um: number, latitude: number,
  location: ObsState['observerLocation'], localR = 0) {
  const camera = PHYSICAL_CAMERA_PRESETS[id];
  const ground = camera.seeingFwhmArcsec > 0;
  const earth = location === 'earth' || (location !== 'in_situ' && !camera.virtualCamera);
  // ACS Handbook §9.4 high/low V endpoints. Assume fixed elongation and V ≈ AB.
  const zodiacal = earth ? ab(22.1 + 1.2 * Math.abs(Math.sin(latitude * Math.PI / 180))) *
    (planck(um, 5772) / planck(.55, 5772) + 1e-7 * planck(um, 270)) : 0;
  const ebl = extragalactic(um);
  // Anchor the total at typical r sky, removing the average external light first.
  // SDSS DR7 r quartiles 20.70–21.03. No lunar or airmass inputs in this scene.
  const airglow = earth && ground ? (ab(camera.skyMagArcsec2) -
    ab(22.7) * planck(.618, 5772) / planck(.55, 5772) - extragalactic(.618)) : 0;
  // Warm optics radiate as a grey body (the MIRI telescope background).
  const thermal = camera.thermal ? camera.thermal.emissivity * planck(um, camera.thermal.kelvin) : 0;
  const galactic = localR * planck(um, 4800) / planck(.618, 4800);
  return { ebl, zodiacal, airglow, thermal, galactic, total: ebl + zodiacal + airglow + thermal + galactic };
}

// The virtual observer inside the scene's local shell (sky-layers.wgsl)
// is aboard the ship. Distant survey views retain the Earth-orbit visit.
// Switching navigation controls at the same position must not change sky.
export function observingSite(location: ObsState['observerLocation'], virtual: boolean, camera: CameraState) {
  if (location && location !== 'auto') return location;
  return virtual ? (Math.hypot(...cameraEye(camera)) < 152 ? 'in_situ' : 'earth') : 'auto';
}

export function photonBudget(out:Float32Array,cam:PhysicalCameraConfig,obs:ObsState,
  camera:CameraState,bands:readonly number[],local=0) {
  const site = observingSite(obs.observerLocation, !!cam.virtualCamera, camera);
  const rotation = cameraRotationMatrix(camera);
  // In the absence of astrometry, use the world equator as the ecliptic.
  const latitude = obs.eclipticLatitudeDeg ?? Math.asin(Math.max(-1, Math.min(1,-rotation[8]!))) * 180 / Math.PI;
  for (const b of [0,1,2] as const) {
    const channel = bandCamera(cam,obs.surveyPreset,bands[b]!);
    const sky = skyComponents(channel.presetId, bands[b]!, latitude, site, local);
    const band = obs.surveyPreset === 'custom_lambda' ? undefined :
      REGISTERED_BANDS.find(f => f.id === obs.bandIds[b] && f.instrument === channel.instrument);
    // A detector with filter-specific amplifiers (SDSS) has no single ADC step.
    // Common-grid approximation. Scale extensive terms by the solid angle
    // ratio and independent read RMS by its square root. Spatial covariance
    // from interpolation and separate visit times are not represented.
    const ratio = computeCameraPixelScaleArcsec(cam)/computeCameraPixelScaleArcsec(channel);
    const area = ratio*ratio;
    const dark = band?.darkCurrentEPerSec ?? channel.darkCurrentEPerSec;
    out[44+b] = band?.gainEPerAdu ?? channel.gainEPerAdu;
    out[48+b] = channel.readNoiseElectrons*ratio;
    out[52+b] = channel.detectorType === 'mcp' || channel.detectorType === 'ideal' ? 0 : channel.fullWellElectrons*area;
    out[56+b] = dark*cam.exposureTimeSec*area;
    const measured = site === 'in_situ' ? undefined : band?.skyMagArcsec2;
    // A measured band background already includes the observatory sky.
    // Only the camera's missing near-clip column is additional.
    const surface = measured == null ? sky.total : ab(measured) + sky.galactic;
    const budget = evaluateDetectorElectronsAndSnr({...channel, stackCount: 1,
      qeBands:band?.qe == null ? channel.qeBands : [band.qe,band.qe,band.qe],
      exposureTimeSec:cam.exposureTimeSec, darkCurrentEPerSec:dark,
      skyMagArcsec2: obs.skyMagArcsec2 ?? 22.5 - 2.5*Math.log10(surface)},
      1, b, 1, band?.zeroPoint);
    out[16+b] = budget.signalElectrons * (cam.finder ?? 1) ** 2;
    out[20+b] = (budget.skyElectronsPerPx + budget.darkElectronsPerPx)*area;
  }
}
