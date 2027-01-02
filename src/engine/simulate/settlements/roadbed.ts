import { waterOn } from '../../../core/physics/matter/weather/wet';
import { succeeded } from '../../../core/result';
import type { RegionalWay } from '../../../makers/built/settlements/routes';
import { greatCircleDistanceM } from '../../../makers/built/ways/ground-sample';
import type { FoundWay } from '../../../makers/built/ways/routes/search';
import type { Answer, Faces } from '../../../universe/address/faces';
import { slopeFromNormal } from '../ways/terrain';

type Ground = Extract<Awaited<ReturnType<Faces['ground']['of']>>, { readonly ok: true }>['value'];
type Substances = Extract<Awaited<ReturnType<Faces['substances']['of']>>, { readonly ok: true }>['value'];
type Waters = Extract<Awaited<ReturnType<Faces['waters']['of']>>, { readonly ok: true }>['value'];

// source: Eurocode 7 / Peck-Hanson-Thornburn: allowable bearing on intact rock is a tenth of uniaxial compressive strength.
const ROCK_BEARING_SAFETY = 0.1;
// source: PRIOR, open-sky roadbed clearance for wagons, lorries and locomotives where no tunnel or bridge limits headroom.
const OPEN_ROAD_CLEARANCE_M = 4.5;
// source: PRIOR, standard navigable mast/superstructure clearance on open water channels.
const OPEN_WATER_CLEARANCE_M = 18;

export interface RoadbedOptions {
  readonly substances?: Substances;
  readonly widthM?: number;
  readonly rail?: boolean;
}

function bearingOf(substances: Substances, rockId: string, knotSpot: { readonly direction: [number, number, number]; readonly cellM: number }): Answer<number | undefined> {
  const sample = substances.at(knotSpot);
  if (!sample.ok) return sample;
  const { bed, youngPa } = sample.value.sound;
  if (bed) return succeeded(bed.bearingPa);
  if (rockId) {
    const rock = substances.stuff({ id: rockId });
    if (rock.ok && rock.value.strength.pushPa.known) return succeeded(rock.value.strength.pushPa.value * ROCK_BEARING_SAFETY);
  }
  return succeeded(youngPa > 0 ? youngPa * 1e-4 : undefined);
}

export function roadbed(ground: Ground, route: FoundWay, options: RoadbedOptions = {}): Answer<RegionalWay['vehicleSurvey']> {
  let sweptClearanceM = Infinity, minBearingPa = Infinity, lanesPerDirection = Infinity, maxGradeTan = 0;
  let singleTrack = false;
  if (route.knots.length < 2) return succeeded(undefined);
  for (const [index, knot] of route.knots.entries()) {
    const previous = route.knots[index === 0 ? 1 : index - 1]!;
    const cellM = Math.abs(knot.cumulativeDistanceM - previous.cumulativeDistanceM);
    if (!(cellM > 0) || knot.layer !== 'ground') return succeeded(undefined);
    const spot = { direction: knot.dir, cellM };
    const sample = ground.at(spot);
    if (!sample.ok) return sample;
    const { roadbed: surveyed, wayTerrain } = sample.value;
    if (surveyed && wayTerrain) {
      minBearingPa = Math.min(minBearingPa, surveyed.bearingPa);
      lanesPerDirection = Math.min(lanesPerDirection, surveyed.lanesPerDirection);
      sweptClearanceM = Math.min(sweptClearanceM, surveyed.clearanceM);
      maxGradeTan = Math.max(maxGradeTan, wayTerrain.slopeTan);
    } else if (options.substances && Array.isArray(sample.value.normal)) {
      const bearing = bearingOf(options.substances, sample.value.rockId, spot);
      if (!bearing.ok) return bearing;
      if (bearing.value === undefined) return succeeded(undefined);
      minBearingPa = Math.min(minBearingPa, bearing.value);
      const widthM = options.widthM ?? 7;
      if (widthM < 6) {
        singleTrack = true;
        lanesPerDirection = 1;
      } else {
        lanesPerDirection = Math.min(lanesPerDirection, Math.max(1, Math.floor(widthM / 6)));
      }
      sweptClearanceM = Math.min(sweptClearanceM, OPEN_ROAD_CLEARANCE_M);
      maxGradeTan = Math.max(maxGradeTan, slopeFromNormal(sample.value.normal, knot.dir));
    } else {
      return succeeded(undefined);
    }
    if (index > 0) {
      const runM = greatCircleDistanceM(previous.positionM, knot.positionM, route.radiusM);
      if (runM > 1e-3) maxGradeTan = Math.max(maxGradeTan, Math.abs(knot.surfaceHeightM - previous.surfaceHeightM) / runM);
    }
  }
  return succeeded({
    medium: options.rail ? 'rail' : 'ground',
    minBearingPa,
    sweptClearanceM,
    maxGradeTan,
    lanesPerDirection,
    ...singleTrack && { singleTrack: true },
    ...options.rail && { rail: true },
  });
}

export function waterway(waters: Waters, route: FoundWay): Answer<RegionalWay['vehicleSurvey']> {
  if (route.knots.length < 2) return succeeded(undefined);
  let minWaterDepthM = Infinity;
  for (const [index, knot] of route.knots.entries()) {
    const previous = route.knots[index === 0 ? 1 : index - 1]!;
    const cellM = Math.abs(knot.cumulativeDistanceM - previous.cumulativeDistanceM);
    if (!(cellM > 0) || knot.layer !== 'water') return succeeded(undefined);
    const wet = waterOn(waters, { direction: knot.dir, cellM });
    if (!wet.ok) return wet;
    if (!wet.value) return succeeded(undefined);
    minWaterDepthM = Math.min(minWaterDepthM, wet.value.depthM);
  }
  return succeeded({ medium: 'water', minWaterDepthM, lanesPerDirection: 1, sweptClearanceM: OPEN_WATER_CLEARANCE_M });
}
