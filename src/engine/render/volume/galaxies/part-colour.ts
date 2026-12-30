import { BoundedMap } from '../../../../core/memory/cache';
import type { BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation';
import type { VolumeBlock } from '../../picture/volume-store';
import { galaxyColour } from './colour';
import type { GalaxyMixture } from './mixture';

export interface GalaxyPart {
  readonly matter: string;
  readonly tree: string;
  readonly treeRoom: number;
  readonly radius: number;
  readonly mixture: GalaxyMixture;
  readonly frame: number;
  readonly unitPc: number;
  readonly lum: number;
}

export interface Observed {
  readonly revision: number;
  readonly bands: BandObservation;
}

export class GalaxyColours {
  private readonly held = new BoundedMap<string, VolumeBlock>(64);

  of({ matter, mixture }: GalaxyPart, { revision, bands }: Observed): VolumeBlock {
    const known = this.held.get(matter);
    if (known?.revision === revision) return known;
    const block = { key: matter + '/colour', revision, data: galaxyColour(mixture, bands) };
    this.held.set(matter, block);
    return block;
  }
}
