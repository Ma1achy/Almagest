import { showerCover } from '../../../core/physics/matter/circulation';
import type { WeatherSample } from '../../../makers/land/weather/sky/column';
import { towerShare, type Footprint } from '../../../makers/shared/particles/cover';

export function precipitationShare({ storm, precipitation }: WeatherSample['sky'], place: Footprint) {
  return storm.rainRateMmH > 0 && precipitation.showeriness === 1
    ? towerShare(place, storm.coreHalfWidthM) / showerCover : 1;
}

// source: linear interpolation of the measured flux between ground and cloud base.
export function fallingRateMmH({ groundRateMmH, cloudBaseRateMmH, cloudBaseM }: WeatherSample['sky']['precipitation'], heightM: number) {
  return groundRateMmH + (cloudBaseRateMmH - groundRateMmH) * heightM / cloudBaseM;
}
