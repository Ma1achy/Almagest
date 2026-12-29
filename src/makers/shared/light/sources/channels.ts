import type { Bands } from '../../../../core/physics/light/emission/bands';
import { bandAroundUm } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { lightAnswer } from './answer';
import type { Channel } from './daylight';

export function lampChannels(bands: Bands, fluxAt: (um: number, restUm: number, index: number) => Answer<number>): Answer<Channel[]> {
  const channels: Channel[] = [];
  for (let index = 0; index < 3; index++) {
    const samples = bands.channels[index], sum = samples?.reduce((total, [, weight]) => total + weight, 0);
    if (!samples || !sum || !Number.isFinite(sum))
      return failed({ kind: 'outside-law', law: 'light', says: 'Supply three weighted wavelength bands' });
    for (const [um, w] of samples) {
      const restUm = um / (1 + bands.z);
      const band = lightAnswer(bandAroundUm(restUm, 0));
      if (!band.ok) return band;
      const flux = fluxAt(um, restUm, index);
      if (!flux.ok) return flux;
      const weight = w / sum;
      channels.push({ band: band.value, index, weight, fluxNmgy: weight * flux.value });
    }
  }
  return succeeded(channels);
}
