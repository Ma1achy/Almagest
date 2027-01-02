import { seenOn, slideExcess } from '../../../land/local-ground/effects/lying';
import type { HappeningLaw } from '../record';
import { hourlyLaw, type HourlyKind } from './hourly';

const LIES_FROM_M = 0.02, FLOOD_FROM_M = 0.02, WET_FROM = 0.5, STEEP = 0.7, DUSTY_FROM_GM2 = 1;

const KINDS: readonly HourlyKind[] = [
  {
    kind: 'snow-lying', label: 'Snow lying', unit: 'm',
    showing(place, hour) {
      const depth = seenOn(place.groundAt(hour).lying).snowDepthM;
      return depth >= LIES_FROM_M ? { strength: depth, why: 'more snow has fallen than has melted' } : undefined;
    },
  },
  {
    kind: 'wet-ground', label: 'Wet ground', unit: 'share',
    showing(place, hour) {
      const share = seenOn(place.groundAt(hour).lying).poreShare;
      return share >= WET_FROM ? { strength: share, why: 'the rain and melt of the last hours have not yet drained' } : undefined;
    },
  },
  {
    kind: 'flood', label: 'Water standing in low places', unit: 'm',
    showing(place, hour) {
      const run = seenOn(place.groundAt(hour).lying).runM;
      return run >= FLOOD_FROM_M ? { strength: run, why: 'water arrives faster than the ground takes it in' } : undefined;
    },
  },
  {
    kind: 'landslide', label: 'Landslides on steep ground', unit: 'times the threshold',
    showing(place, hour) {
      const excess = slideExcess(place.groundAt(hour).fell, STEEP);
      return excess > 0 ? { strength: 1 + excess, why: 'so much water has soaked in that steep soil gives way' } : undefined;
    },
  },
  {
    kind: 'frost', label: 'Frost', unit: 'share',
    showing(place, hour) {
      const frost = place.groundAt(hour).lying.frost;
      return frost >= 0.2 ? { strength: frost, why: 'the ground cooled below freezing under a calm, clear sky' } : undefined;
    },
  },
  {
    kind: 'dew', label: 'Dew', unit: 'share',
    showing(place, hour) {
      const dew = place.groundAt(hour).lying.dew;
      return dew >= 0.2 ? { strength: dew, why: 'the ground cooled below the dew point of a calm, clear night' } : undefined;
    },
  },
  {
    kind: 'settled-dust', label: 'Dust lying', unit: 'g/m²',
    showing(place, hour) {
      const dust = place.groundAt(hour).lying.dustGM2;
      return dust >= DUSTY_FROM_GM2 ? { strength: dust, why: 'dust from the air has settled and no rain has washed it off' } : undefined;
    },
  },
];

export const landLaws = (address: string, placeFor: Parameters<typeof hourlyLaw>[1]): HappeningLaw[] =>
  KINDS.map(of => hourlyLaw(address, placeFor, of));
