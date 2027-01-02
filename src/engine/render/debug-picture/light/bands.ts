import type { Bands } from '../../../../core/physics/light/emission/bands';
import { coneOf } from '../../../../core/physics/light/filters/cones';
import { filterWindows, mixedWindows } from '../../../../core/physics/light/filters/windows';
import { channelMixFor } from '../../../../makers/cosmos/galaxy/spectrum/band-colours';
import { bandRedshift, channelWidths, type BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { channelBands } from '../../../../makers/cosmos/galaxy/spectrum/transport';

export function observedBands(obs: BandObservation): Bands {
  const z = bandRedshift(obs), curves = !!obs.look && obs.bandIds.every(id => coneOf(id) >= 0);
  if (obs.filters) return { channels: channelBands(obs), z, filters: obs.filters };
  const mix = obs.look && channelMixFor(obs);
  if (mix) return { channels: channelBands(obs), z, filters: mix.map((terms, c) => ({ id: terms.map(({ bandId, weight }) => bandId + '*' + +weight.toFixed(4)).join('+') || obs.bandIds[c]!,
    windows: terms.flatMap(({ bandId, weight, nebularDeltaOnly }) => mixedWindows(bandId, weight, !!nebularDeltaOnly, z)) })) };
  return { channels: channelBands(obs), z, widths: channelWidths(obs), ...curves && { filters: obs.bandIds.map(id => ({ id, windows: filterWindows(id, z) })) } };
}
