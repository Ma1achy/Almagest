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
  // source: OURS, no place of this world holds a liquid, so nobody has to ask it place by place
  readonly holdsNone?: boolean;
  // source: OURS, whoever reads the waves of a sea in a picture waits for the storms behind its swell first, which a hand follows back
  swellsSoon?(): Promise<void>;
  channelAt?(spot: Spot): Answer<ChannelReading>;
  floatAt?(body: FloatingBodyRecord, spot: Spot): Answer<BuoyancyReading>;
  shoreAt?(tile: TileAt): Promise<Answer<ShoreMap | undefined>>;
  runoffAt?(spot: Spot): Answer<RiverRunoffReading>;
}

declare module '../../../universe/address/faces' {
  // source: OURS, the first waters of a world are its seas alone, which stand as soon as its form does, until the climate, the weather and the rivers are there
  interface Faces { readonly waters: Face<Waters>; readonly 'first-waters': Face<Pick<Waters, 'at' | 'dryAt' | 'holdsNone'>> }
}
