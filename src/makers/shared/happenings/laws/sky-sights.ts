import type { SightKind } from '../../../land/local-ground/effects/sights';
import type { HappeningLaw } from '../record';
import { hourlyLaw } from './hourly';
import type { PlaceHours } from './place-hours';

const LABELS: Readonly<Record<SightKind, string>> = {
  rain: 'Rain', drizzle: 'Drizzle', 'freezing-rain': 'Freezing rain', snowfall: 'Snowfall', sleet: 'Sleet', hail: 'Hail', virga: 'Virga',
  rainbow: 'Rainbow', 'second-bow': 'Second rainbow', 'fog-bow': 'Fog bow', glory: 'Glory', corona: 'Corona', halo: 'Halo',
  'far-halo': 'Outer halo', 'sun-dogs': 'Sun dogs', 'sun-pillar': 'Sun pillar', 'zenith-arc': 'Arc round the zenith',
  'green-flash': 'Green flash', mirage: 'Mirage', 'night-shining-cloud': 'Night-shining cloud', 'shelf-cloud': 'Shelf cloud',
  'dust-wall': 'Dust wall', whirlwind: 'Whirlwinds', lightning: 'Thunderstorm lightning',
};

const SEEN_FROM = 0.1;

export function skySightLaws(address: string, placeFor: Parameters<typeof hourlyLaw>[1]): HappeningLaw[] {
  return (Object.keys(LABELS) as SightKind[]).map(kind => hourlyLaw(address, placeFor, {
    kind,
    label: LABELS[kind],
    unit: 'share',
    showing(place: PlaceHours, hour: number) {
      const sight = place.at(hour)?.sights.find(s => s.kind === kind);
      return sight && sight.strength >= SEEN_FROM ? { strength: sight.strength, why: sight.why } : undefined;
    },
  }));
}
