import type { ChannelReading } from './channel/reading';
import type { WaterReading } from './face';
import type { RiverRunoffReading } from './rivers/runoff';
import type { BuoyancyReading, FloatingBodyRecord } from './sea/float';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Waters {
  at(spot: Spot): Answer<WaterReading>;
  channelAt?(spot: Spot): Answer<ChannelReading>;
  floatAt?(body: FloatingBodyRecord, spot: Spot): Answer<BuoyancyReading>;
  runoffAt?(spot: Spot): Answer<RiverRunoffReading>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly waters: Face<Waters> }
}
