import { BoundedMap } from '../../../core/memory/cache';
import type { BandObservation } from '../../../makers/cosmos/galaxy/spectrum/observation';
import { transportKey } from '../../../makers/cosmos/galaxy/spectrum/observation-key';
import { compileBandLut } from '../../../makers/cosmos/galaxy/spectrum/transport';

export type BandTable = ReturnType<typeof compileBandLut>;
const tables = new BoundedMap<string, BandTable>(6);

export const bandTable = (obs: BandObservation): BandTable => tables.getOrMake(transportKey(obs), () => compileBandLut(obs));
