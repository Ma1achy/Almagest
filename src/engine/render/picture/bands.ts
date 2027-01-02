import { each } from '../../../core/math/geometry/components';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { W_M2_HZ_PER_NMGY } from '../../../core/physics/light/planck';
import { bandAroundUm, bandWidthHz, type SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { LightOf } from '../../../makers/shared/light/gives';

export interface Channels {
  readonly bands: Bands;
  readonly windows: readonly { band: SpectralBand; weight: number; channel: number }[];
  readonly wm2PerNmgy: Vec3;
}

export function bandsKey(bands: Bands): string {
  return JSON.stringify([bands.z, bands.channels, bands.widths ?? null, bands.filters?.map(({ id }) => id) ?? null]);
}

export function channelsOf(bands: Bands): Answer<Channels> {
  const windows: Channels['windows'][number][] = [];
  const wm2PerNmgy: Vec3 = [0, 0, 0];
  const invalid = failed({ kind: 'outside-law', law: 'picture', says: 'Supply three weighted bands with a positive frequency width.' });
  if (bands.channels.length !== 3) return invalid;
  if (bands.filters) {
    bands.filters.forEach(({ windows: curve }, channel) => curve.forEach(({ band, weight, line }) => {
      windows.push({ band, weight, channel });
      if (!line) wm2PerNmgy[channel]! += weight * bandWidthHz(band) * W_M2_HZ_PER_NMGY / (1 + bands.z);
    }));
    return succeeded({ bands, windows, wm2PerNmgy });
  }
  for (const [channel, samples] of bands.channels.entries()) {
    for (const [um, weight] of samples) {
      const result = bandAroundUm(um / (1 + bands.z), bands.widths?.[channel] ?? undefined);
      if (!result.ok || !(weight >= 0)) return invalid;
      const band = result.value;
      windows.push({ band, weight, channel });
      wm2PerNmgy[channel]! += weight * bandWidthHz(band) * W_M2_HZ_PER_NMGY / (1 + bands.z);
    }
    if (!(wm2PerNmgy[channel]! > 0)) return invalid;
  }
  return succeeded({ bands, windows, wm2PerNmgy });
}

export const inWatts = (channels: Channels, nmgy: ArrayLike<number>) => each(c => nmgy[c]! * channels.wm2PerNmgy[c]!);

// source: OURS, a light is summed once for the bands it is seen through, for a world asks for its own in every picture
const sums = new WeakMap<object, Map<string, Answer<Vec3>>>();

export function powerW(light: Pick<LightOf, 'gives'>, channels: Channels, reflected?: Vec3): Answer<Vec3> {
  if (reflected) return summedW(light, channels, reflected);
  const key = bandsKey(channels.bands), known = sums.get(light) ?? new Map<string, Answer<Vec3>>(), sum = known.get(key) ?? summedW(light, channels);
  if (sum.ok) sums.set(light, known.set(key, sum));
  return sum;
}

function summedW(light: Pick<LightOf, 'gives'>, channels: Channels, reflected?: Vec3): Answer<Vec3> {
  const watts: Vec3 = [0, 0, 0];
  for (const { channel, band, weight } of channels.windows) {
    const read = light.gives(band);
    if (!read.ok) return read;
    watts[channel]! += weight * read.value.totalWatts;
    if (reflected) for (const part of read.value.parts) if (part.reflected) reflected[channel]! += weight * part.watts;
  }
  return succeeded(watts);
}
