import { failed, succeeded, type Result } from '../../../../core/result';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import { atPlace } from '../../../run/fields/addressed';
import { visibleBands } from '../../matter/surface/answers';
import { channelsOf, powerW } from '../../picture/bands';

export type RadianceFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface RadianceVerbAsk {
  readonly args: readonly string[];
  readonly address: string | null;
  readonly moment: Moment;
  readonly take: Take;
  readonly live?: { numbers(): Readonly<Record<string, number>> };
}

export interface RadianceDoctorAsk {
  readonly address: string | null;
  readonly moment: Moment;
}

export interface RadianceDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

async function source(take: Take, place: PlaceAsked): Promise<Answer<[number, number, number]>> {
  const channels = channelsOf(visibleBands);
  if (!channels.ok) return channels;
  const light = await atPlace(take, 'light', place);
  if (!light.ok) return light;
  return powerW(light.value, channels.value);
}

export async function measure(ask: RadianceVerbAsk): Promise<Result<unknown, RadianceFault>> {
  const address = ask.args[1] ?? ask.address;
  if (ask.args[0] !== 'why' || !address) return failed({ kind: 'usage', say: 'Use radiance why ADDRESS.' });
  const result = await source(ask.take, { address, moment: ask.moment });
  if (!result.ok) return result;
  const frame = ask.live?.numbers();
  return succeeded({ address, moment: String(ask.moment), watts: result.value, channelsUm: visibleBands.channels,
    units: { watts: 'W', referenceWm2Sr: 'W m^-2 sr^-1', pageLightMs: 'ms', matterUploadedBytes: 'B' },
    from: 'Band power from light.gives, before ray extinction and camera exposure.',
    ...frame?.lightPixels && { pixels: frame.lightPixels, tiles: frame.lightTiles, passes: frame.lightPasses,
      samples: frame.raySamples, maxSamplesPerRay: frame.maxRaySamples, referenceWm2Sr: frame.referenceWm2Sr,
      stride: frame.lightStride, exact: Boolean(frame.lightExact), settled: Boolean(frame.lightSettled),
      pageLightMs: frame.lightPageMs, matterUploadedBytes: frame.lightMatterUploadedBytes } });
}

export async function check({ address, moment }: RadianceDoctorAsk, take?: Take): Promise<RadianceDoctorLine | undefined> {
  if (!take || !address) return;
  const answer = await source(take, { address, moment });
  return answer.ok ? { of: 'radiance', state: 'healthy', says: 'Visible band power in W, ' + answer.value.join(', ') } :
    { of: 'radiance', state: answer.error.kind === 'part-not-in-yet' ? 'late' : 'fails',
      says: JSON.stringify(answer.error), next: 'radiance why ' + address };
}
