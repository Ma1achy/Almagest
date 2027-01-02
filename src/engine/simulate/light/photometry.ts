import { lightSpeedUmS } from '../../../core/physics/constants';
import { luminance } from '../../../core/physics/light/colour/luminance';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { failed, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import type { Torch } from '../../../core/physics/light/emission/torch';
import { FLASH } from './flash';
import { blackBodySurfaceWatts, narrowLineShare, type SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { beamSolidAngleSr, buildGivesReading, type EmissionPart, type GivesReading } from '../../../makers/shared/light/reading';

interface WhiteBeam {
  name: string;
  lumens: number;
  temperatureK: number;
  halfAngleRad: number;
}

export function carriedLampGives(
  { torch, flashShutterS }: { readonly torch?: Torch; readonly flashShutterS?: number | null },
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const parts: EmissionPart[] = [], white: WhiteBeam[] = [];
  const beam = { family: 'ships', direction: 'beamed', bipolar: false, basis: 'theory' } as const;
  if (torch) {
    if (!(torch.degrees > 0 && torch.degrees <= 180))
      return failed({ kind: 'unphysical-parameter', parameter: 'beam width in degrees', value: torch.degrees, expected: 'Choose a beam width above zero up to 180 degrees.' });
    // source: A beam width is the full angle between the two edges of the cone.
    const halfAngleRad = torch.degrees * Math.PI / 360;
    if ('um' in torch) {
      if (!(Number.isFinite(torch.um) && torch.um > 0 && Number.isFinite(torch.watts) && torch.watts >= 0))
        return failed({ kind: 'unphysical-parameter', parameter: 'torch', value: torch.watts, expected: 'Give a positive wavelength in micrometres and nonnegative watts.' });
      const watts = torch.watts * narrowLineShare(band, lightSpeedUmS / torch.um, 0);
      if (watts > 0) parts.push({ ...beam, watts, halfAngleRad, name: 'Monochromatic laser/LED torch',
        mechanism: 'Single-wavelength carried torch beam', source: 'Torch radiant power and wavelength' });
    } else white.push({ name: 'Carried white flashlight', halfAngleRad, lumens: torch.lumens, temperatureK: torch.kelvin });
  }
  if (flashShutterS != null) {
    if (!(flashShutterS > 0 && Number.isFinite(flashShutterS)))
      return failed({ kind: 'unphysical-parameter', parameter: 'flash exposure in seconds', value: flashShutterS, expected: 'Give a positive exposure time.' });
    // source: Luminous flux of a uniform beam equals on-axis candela times its solid angle.
    const lumens = FLASH.candelaS / flashShutterS * beamSolidAngleSr(Math.cos(FLASH.edge), false);
    white.push({ name: 'Camera xenon flash', temperatureK: FLASH.kelvin, halfAngleRad: FLASH.edge, lumens });
  }
  let areaM2 = 0;
  for (const { name, lumens, temperatureK, halfAngleRad } of white) {
    if (!(Number.isFinite(lumens) && lumens >= 0))
      return failed({ kind: 'unphysical-parameter', parameter: 'lumens', value: lumens, expected: 'Give a nonnegative luminous flux.' });
    // source: CIE photopic luminance integrated over a Lambertian hemisphere gives pi times luminance in lm/m².
    const exitanceLmM2 = Math.PI * luminance(temperatureK);
    if (!(exitanceLmM2 > 0 && Number.isFinite(exitanceLmM2)))
      return failed({ kind: 'unphysical-parameter', parameter: 'temperature in kelvin', value: temperatureK, expected: 'Give a colour temperature with measurable visible emission.' });
    const emittingM2 = lumens / exitanceLmM2;
    areaM2 += emittingM2;
    const { watts } = blackBodySurfaceWatts(band, temperatureK, emittingM2);
    if (watts > 0) parts.push({ ...beam, name, watts, temperatureK, halfAngleRad,
      mechanism: Math.round(temperatureK) + ' K collimated beam', source: 'CIE photopic response and Planck spectral radiance' });
  }
  return buildGivesReading({ address: 'lamp:carried', family: 'ships', band, moment, areaM2, parts,
    darkBecause: !torch && flashShutterS == null ? 'Dark, because the hand flashlight and camera flash are off'
      : 'Dark, because the carried lamp emits no light in ' + band.id });
}
