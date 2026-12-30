import { succeeded } from '../../../core/result';
import type { PlaceAsked, Take } from '../../../universe/address/faces';
import { readStrangeFromFaces } from './face';
import type { StrangeWorldReading } from './record';
import { sampleShapeSpot } from './shape';

function strangePlanetField(
  id: string,
  name: string,
  unit: string,
  family: 'physics' | 'chemistry' | 'generation',
  science: 'physics' | 'chemistry' | 'geology' | 'climate',
  source: string,
  measure: (reading: StrangeWorldReading) => number | string | null,
) {
  return {
    id,
    name,
    unit,
    scale: 'planet' as const,
    shape: 'body' as const,
    family,
    science,
    range: 'sample' as const,
    colour: 'linear' as const,
    state: 'used' as const,
    reads: [],
    faces: ['interior', 'climate', 'crust', 'waters', 'weather', 'ages', 'light'] as const,
    finest: 'one world record',
    cost: 'one strange-world face reading',
    source,
    async from(asked: PlaceAsked, take: Take) {
      const reading = await readStrangeFromFaces(asked, 1, take);
      if (!reading.ok) return reading;
      return succeeded(() => measure(reading.value));
    },
  };
}

export const strangeFields = [
  strangePlanetField(
    'planet.strangeChemistry',
    'Surface chemistry regime',
    'kind',
    'chemistry',
    'chemistry',
    'interior + climate + crust → strange world chemistry',
    r => r.record.chemistry,
  ),
  strangePlanetField(
    'planet.strangeFigure',
    'Planetary figure kind',
    'kind',
    'physics',
    'physics',
    'hydrostatic spin + tidal Roche figure',
    r => r.figure.kind,
  ),
  strangePlanetField(
    'planet.strangeFlattening',
    'Figure flattening',
    'ratio',
    'physics',
    'physics',
    'Darwin-Radau oblate/tidal flattening (a - c) / a',
    r => r.figure.flattening,
  ),
  strangePlanetField(
    'planet.strangePlumbTilt',
    'Mid-latitude plumb tilt',
    'deg',
    'physics',
    'physics',
    'angle between geometric normal and effective gravity at 45 deg',
    r => {
      const spot = sampleShapeSpot(r.record, [0.70710678, 0, 0.70710678], r.figure);
      return spot.ok ? spot.value.plumbTiltDeg : null;
    },
  ),
  strangePlanetField(
    'planet.strangeDayNightWind',
    'Day-to-night wind speed',
    'm/s',
    'physics',
    'climate',
    'thermal gradient and vapour pressure forcing',
    r => r.dayNightWindMS,
  ),
  strangePlanetField(
    'planet.strangeMetalFrost',
    'Metal frost condensation altitude',
    'm',
    'chemistry',
    'geology',
    'heavy-metal sulphide condensation lapse altitude',
    r => r.metalFrostAltitudeM,
  ),
  strangePlanetField(
    'planet.strangeVirgaFloor',
    'Virga rain evaporation floor',
    'm',
    'physics',
    'climate',
    'falling droplet evaporation before reaching ground',
    r => r.virgaFloorM,
  ),
  strangePlanetField(
    'planet.strangeCrumblingRate',
    'Sub-Roche crumbling mass loss',
    'kg/s',
    'physics',
    'geology',
    'thermal sublimation and Roche stripping rate',
    r => r.crumblingRateKgS,
  ),
] as const;
