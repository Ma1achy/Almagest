import { failed, succeeded } from '../../../../../core/result';
import { add, cross, dot, magnitude } from '../../../../../core/math/vec';
import type { Answer } from '../../../../../universe/address/faces';
import { placeParts } from '../../../../../universe/address/place-key';
import { nearestSteps, seconds, type Moment } from '../../../../../universe/time/clock';
import type { Seconds } from '../../../../../core/units';
import { DAY } from '../../../../../universe/systems/record';
import type { MicrolensEvent, MicrolensTrack } from './gives';
import { einstein, MAS } from './single';

function inField({ direction, solidAngleSr, sourceM, sourceVelocityMps }: NonNullable<MicrolensTrack['field']>, afterS: Seconds) {
  const place = add(sourceM, sourceVelocityMps, afterS);
  const offRad = Math.atan2(magnitude(cross(place, direction)), dot(place, direction));
  // source: spherical cap area Ω = 4π sin²(θ/2).
  return 4 * Math.PI * Math.sin(offRad / 2) ** 2 <= solidAngleSr;
}

export function survey(tracks: readonly MicrolensTrack[], start: Moment, until: Moment): Answer<readonly MicrolensEvent[]> {
  if (until <= start) return failed({ kind: 'outside-law', law: 'microlensing survey', says: 'End the survey after its start.' });
  const spanS = seconds(until - start);
  const events: MicrolensEvent[] = [];
  for (const track of tracks) {
    const { lens, source, lensMassSun, lensDistanceKpc, sourceDistanceKpc, sourceRadiusRad, offsetRad, relativeRadPerS } = track;
    if (!(placeParts(lens).ok && placeParts(source).ok && lens !== source &&
      lensMassSun > 0 && lensDistanceKpc > 0 && sourceDistanceKpc > lensDistanceKpc && sourceRadiusRad > 0 &&
      [lensMassSun, lensDistanceKpc, sourceDistanceKpc, sourceRadiusRad, ...offsetRad, ...relativeRadPerS].every(Number.isFinite))) {
      return failed({ kind: 'outside-law', law: 'microlens track', says: `Give ${lens} and ${source} finite parallel sky coordinates, positive mass and radius, and a source behind the lens.` });
    }
    const motionRadS = Math.hypot(...relativeRadPerS);
    if (motionRadS === 0) continue;
    const [x, y] = offsetRad;
    const dx = relativeRadPerS[0] / motionRadS, dy = relativeRadPerS[1] / motionRadS;
    const peakS = -(x * dx + y * dy) / motionRadS;
    if (!(peakS >= 0 && peakS < spanS) || track.field && !inField(track.field, peakS)) continue;
    const einsteinRad = einstein(lensMassSun, lensDistanceKpc, sourceDistanceKpc).mas * MAS;
    const impact = Math.abs(x * dy - y * dx) / einsteinRad;
    const einsteinS = einsteinRad / motionRadS;
    const sourceRadiusEinstein = sourceRadiusRad / einsteinRad;
    if (!(einsteinRad > 0 && einsteinS > 0 && sourceRadiusEinstein > 0 &&
      [einsteinRad, einsteinS, sourceRadiusEinstein, impact].every(Number.isFinite))) {
      return failed({ kind: 'outside-law', law: 'microlensing scale', says: `Give ${lens} and ${source} a resolved Einstein angle, crossing time and apparent source size.` });
    }
    // source: Paczyński 1986, event cross section within one Einstein radius.
    if (impact > 1) continue;
    const peak = start + nearestSteps(peakS);
    if (peak < until) events.push({ id: `${lens}:${source}`, lens, source, peak, impact, einsteinDays: einsteinS / DAY, lensMassSun, sourceRadiusEinstein, einsteinRad });
  }
  return succeeded(events.sort((a, b) => a.peak < b.peak ? -1 : a.peak > b.peak ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
