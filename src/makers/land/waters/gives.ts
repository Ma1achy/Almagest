import { succeeded } from '../../../core/result';
import type { ChannelReading } from './channel/reading';
import type { WaterReading } from './face';
import type { RiverRunoffReading } from './rivers/runoff';
import type { BuoyancyReading, FloatingBodyRecord } from './sea/float';
import type { TileAt } from '../../../universe/address/place-key';
import type { ShoreMap } from './shore/solve';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Waters {
  at(spot: Spot & { readonly mean?: boolean }): Answer<WaterReading>;
  dryAt?(spot: Spot): boolean;
  // source: OURS, whoever reads the waves of a sea in a picture waits for the storms behind its swell first, which a hand follows back
  swellsSoon?(): Promise<void>;
  channelAt?(spot: Spot): Answer<ChannelReading>;
  floatAt?(body: FloatingBodyRecord, spot: Spot): Answer<BuoyancyReading>;
  shoreAt?(tile: TileAt): Promise<Answer<ShoreMap | undefined>>;
  runoffAt?(spot: Spot): Answer<RiverRunoffReading>;
}

// source: OURS, whoever wants only to know whether water lies somewhere asks here, and on dry ground no wave, wind or ice is worked out
export function waterOn(waters: Pick<Waters, 'at' | 'dryAt'>, spot: Spot): Answer<WaterReading | undefined> {
  if (waters.dryAt?.(spot)) return succeeded(undefined);
  const read = waters.at(spot);
  return read.ok && !read.value.surfacePresent ? succeeded(undefined) : read;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly waters: Face<Waters> }
}
