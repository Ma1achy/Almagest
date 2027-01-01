import { standardPressurePa } from '../core/physics/constants';
import { succeeded, unhandled } from '../core/result';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../universe/address/faces';
import { directionalSky } from './planner';
import { dustHaze } from './sky/air';
import { observingWeatherFromSample, type ObservingWeather } from './weather';

interface SeeingSite {
  readonly point: { readonly dir?: Spot['direction']; readonly altitudeM?: number };
}

function formatFault(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'outside-law': return fault.says;
    case 'nothing-there': return `No ${fault.what} at ${fault.address}`;
    case 'part-not-in-yet': return `Not in yet — ${fault.what}`;
    case 'not-in-yet': return `Not in yet — ${fault.face}`;
    case 'not-loaded': return `${fault.face} could not load. ${fault.why}`;
    case 'off': return `${fault.giver} is off`;
    case 'circle': return `Instruments depend on themselves through ${fault.path.join(' / ')}`;
    default: return unhandled(fault);
  }
}

async function weatherField(
  asked: PlaceAsked,
  take: Take,
  pick: (cond: ObservingWeather) => number | string,
): Promise<Answer<(site: SeeingSite) => number | string | undefined>> {
  const face = await take('weather');
  if (!face.ok) return face;
  const weather = await face.value.of(asked);
  if (!weather.ok) return weather;
  return succeeded(site => {
    const dir = site.point.dir;
    if (!dir) return;
    const sample = weather.value.at({ direction: dir, heightM: site.point.altitudeM ?? 0, cellM: 1000 });
    if (!sample.ok) return formatFault(sample.error);
    return pick(observingWeatherFromSample(sample.value));
  });
}

export function seeingField(
  asked: PlaceAsked,
  take: Take,
): Promise<Answer<(site: SeeingSite) => number | string | undefined>> {
  return weatherField(asked, take, cond => cond.seeingArcsec);
}

export function skyBrightnessField(
  asked: PlaceAsked,
  take: Take,
): Promise<Answer<(site: SeeingSite) => number | string | undefined>> {
  return weatherField(asked, take, cond => {
    const sky = directionalSky({
      altDeg: 90,
      azDeg: 0,
      heightM: cond.altitudeM,
      sunAltDeg: cond.solarElevationDeg,
      haze: dustHaze(cond.dustOpticalDepth),
      cloudCover: cond.cloudCover,
      pressureShare: Math.min(1, cond.pressurePa / standardPressurePa),
    });
    return sky.ok ? sky.value.skyV : formatFault(sky.error);
  });
}
