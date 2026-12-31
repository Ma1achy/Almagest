import type { Answer } from '../../../../universe/address/faces';
import { dot, type Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../core/physics/light/planck';
import { failed, succeeded } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import type { AirWindowsRecord } from '../records';
import type { OccluderSphere } from '../sources';
import { lampChannels } from './channels';
import type { Illumination, Landing, Lamp, WithDaylight } from './daylight';
import { surfaceBeams } from './incident';

export interface DesignSky {
  radiusM: number;
  air?: AirWindowsRecord;
  aroundNmgy?: (bands: Bands) => Vector3;
  landing?: (bands: Bands) => Landing;
  stars: (OccluderSphere & { temperatureK: number; sends?: number })[];
}

declare module '../gives' {
  interface LightOf extends WithDaylight {
    overDesign?: typeof overDesign;
  }
}

export function overDesign(moment: Moment, { radiusM, air, stars, aroundNmgy, landing }: DesignSky) {
  return surfaceBeams(moment, radiusM, air, (bands): Answer<Illumination> => {
    const lamps: Lamp[] = [];
    if (!stars.length) return failed({ kind: 'part-not-in-yet', what: 'illuminating star in the design' });
    for (const { temperatureK, sends = 1, ...disc } of stars) {
      // source: solid angle of a uniformly bright projected stellar disc
      const angleSr = Math.PI * disc.radiusM ** 2 / dot(disc.positionM, disc.positionM);
      const channels = lampChannels(bands, um => succeeded(sends * angleSr * radiance(temperatureK, um, bands.z)));
      if (!channels.ok) return channels;
      lamps.push({ ...disc, channels: channels.value });
    }
    return succeeded({ lamps, occluders: stars, aroundNmgy: aroundNmgy?.(bands), landing: landing?.(bands) });
  });
}
