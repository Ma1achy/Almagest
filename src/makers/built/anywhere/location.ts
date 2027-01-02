import { placedOver } from '../../land/planet-sites/land/ground/datum-radius';
import { log2 } from '../../../core/math/det';
import { cross, len, scale, spin, TAU, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { EnclosureSite } from '../enclosures/gives';
import { missing, refuse, waveClearance, waveHeightM } from './support';
import { phase, rate, steps, YEAR_S, type Moment } from '../../../universe/time/clock';
import type { Carrier, Surroundings } from './design';
import type { Survey } from './survey';

export interface Location {
  readonly anchor?: Surroundings['anchor'];
  readonly direction: Vec3;
  readonly heightM: number;
  readonly velocityMS: Vec3;
  readonly positionM: Vec3;
}

export function restAt(carrier: Carrier, copies: number, outside: Surroundings, survey: Survey, stopped: Moment | undefined, breach: Moment | undefined, sealHalfLifeYears: number) {
  if (stopped === undefined) return;
  if (carrier.kind === 'leg' || carrier.kind === 'wheel') return stopped;
  if (carrier.kind !== 'lift' && carrier.kind !== 'float') return;
  const { support } = survey;
  // source: Archimedes. The sealed fraction of a pontoon must displace the load below the wave trough.
  // source: the kit sizes filled balloons for neutral buoyancy. A rigid evacuated cell has its measured lift reserve.
  const fraction = carrier.kind === 'float' ? support.draughtM! / (carrier.keelM - outside.sea!.waveM) :
    carrier.filling === 'vacuum' ? survey.massKg * outside.gravityMS2 / (survey.support.liftN! * copies) : 1;
  // source: invert kit sealedShare to find the first unsupported instant.
  const lost = stopped + steps(-log2(fraction) * sealHalfLifeYears * YEAR_S);
  return breach !== undefined && breach < lost ? breach : lost;
}

export function locationAt(carrier: Carrier, outside: Surroundings, survey: Survey, elapsed: Moment, resting: boolean): Location {
  const { direction, velocityMS } = outside;
  const heightM = resting && carrier.kind === 'float' ? outside.heightM - outside.sea!.depthM :
    resting && carrier.kind === 'lift' ? 0 : outside.heightM;
  const distanceM = len(placedOver(outside, direction, outside.heightM));
  const axis = unit(cross(direction, velocityMS));
  const flowMS = len(cross(direction, velocityMS));
  const moving = carrier.kind === 'lift' || carrier.kind === 'float' && carrier.drift;
  const turning = carrier.kind === 'leg' || carrier.kind === 'wheel';
  const periodS = survey.support.periodS;
  // source: relative angular velocity in the host's rotating ground frame. Connected lift terminals are fixed to it.
  const turnsPerS = periodS && carrier.kind === 'orbit' && !carrier.lifts ? 1 / periodS - 1 / outside.orbit!.dayS : 0;
  // source: constant launch-current advection along a great circle. Circular orbits turn in the equatorial plane.
  const speedMS = turning ? outside.dawnMS! : moving ? flowMS : TAU * distanceM * turnsPerS;
  const normal: Vec3 = moving ? axis : [0, 0, 1];
  const angle = speedMS === 0 ? 0 : TAU * phase(elapsed, rate(TAU * distanceM / speedMS));
  const here = spin(direction, normal, angle);
  return { anchor: outside.anchor, direction: here, heightM, positionM: placedOver(outside, here, heightM), velocityMS: resting ? [0, 0, 0] : scale(cross(normal, here), speedMS) };
}

export async function atWaterline(take: Take, host: PlaceAsked, site: EnclosureSite, radiusM: number): Promise<Answer<EnclosureSite>> {
  const { settlement } = site;
  if (!settlement) return missing('the hull position at this date');
  const waters = await take('waters');
  if (!waters.ok) return waters;
  const sea = await waters.value.of(host);
  if (!sea.ok) return sea;
  const { location, survey, stage } = settlement;
  const spot = { direction: location.direction, cellM: survey.spanM };
  const surface = sea.value.at(spot);
  if (!surface.ok) return surface;
  const { surfacePresent, surfaceLevelM, figureRiseM = 0, depthM, wave, iceThicknessM } = surface.value;
  if (!surfacePresent) return refuse('draught', 'Choose a track over open water at this date.');
  const sunk = stage === 'sunk';
  if (!sunk) {
    if (iceThicknessM > 0) return refuse('ice', 'Choose an ice-free track for the hull.');
    const safe = waveClearance(survey.support.freeboardM!, depthM - survey.support.draughtM!, waveHeightM(wave));
    if (!safe.ok) return safe;
  }
  const heightM = surfaceLevelM - (sunk ? depthM : 0);
  const here = { ...location, heightM, positionM: scale(location.direction, radiusM + figureRiseM + heightM) };
  const moved = { ...site, settlement: { ...settlement, location: here } };
  if (!sunk) return succeeded(moved);
  const bed = sea.value.at({ ...spot, heightM: -depthM });
  if (!bed.ok) return bed;
  return succeeded({ ...moved, pressurePa: bed.value.column.pressurePa });
}
