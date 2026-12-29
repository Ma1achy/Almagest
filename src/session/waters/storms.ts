import { failed, succeeded } from '../../core/result';
import type { StormSwellTrack } from '../../makers/land/waters/sea/storm-swell';
import type { Weather } from '../../makers/land/weather/gives';
import type { Answer } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';

// source: eight temporal intervals per tracked storm lifetime.
const TRACK_POINTS = 9;

export function swellTracks(air: Weather | undefined, moment: Moment): Answer<readonly StormSwellTrack[]> {
  if (!air) return succeeded([]);
  if (!air.storms || !air.track) return failed({ kind: 'part-not-in-yet', what: 'storm tracks for swell' });
  const tracks: StormSwellTrack[] = [];
  for (const storm of air.storms) {
    if (storm.kind !== 'extratropical-low' && storm.kind !== 'tropical-cyclone') continue;
    const track = air.track(storm, TRACK_POINTS);
    if (!track.ok) return track;
    const wind = track.value.filter(point => point.moment < moment)
      .map(point => ({ moment: point.moment, from: point.centerDir, windMS: point.peakWindMS }));
    wind.push({ moment, from: storm.centerDir, windMS: storm.peakWindMS });
    tracks.push({ radiusM: storm.radiusM, wind });
  }
  return succeeded(tracks);
}
