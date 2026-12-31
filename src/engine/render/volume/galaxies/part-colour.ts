import { BoundedMap } from '../../../../core/memory/cache';
import type { Vector3 } from '../../../../core/math/vec';
import type { BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation';
import type { VolumeBlock } from '../../picture/volume-store';
import { galaxyColour, type KnownEscape } from './colour';
import { GalaxyColour } from './layout';
import { LIGHT_TABLE_ROWS } from './light-table';
import type { GalaxyMixture } from './mixture';

export interface GalaxyPart {
  readonly galaxy: string;
  readonly side: number;
  readonly matter: string;
  readonly tree: string;
  readonly treeRoom: number;
  readonly radius: number;
  readonly mixture: GalaxyMixture;
  readonly frame: number;
  readonly unitPc: number;
  readonly lum: number;
  readonly near?: VolumeBlock;
  readonly radiusPx?: number;
}

export interface Observed {
  readonly revision: number;
  readonly bands: BandObservation;
}

const EXACT_SIDE = 128;
const LIT_SIDE = 256;

export class GalaxyColours {
  private readonly held = new BoundedMap<string, VolumeBlock>(64);
  private readonly shares = new BoundedMap<string, KnownEscape>(1024);

  of({ galaxy, side, matter, mixture }: GalaxyPart, { revision, bands }: Observed): VolumeBlock {
    const known = this.held.get(matter);
    if (known?.revision === revision) return known;
    const name = `${galaxy}@${revision}`, block: VolumeBlock = {
      key: matter + '/colour', revision, ...side >= LIT_SIDE && { room: GalaxyColour.rows + LIGHT_TABLE_ROWS }, data: galaxyColour(mixture, bands, this.shares.get(name)),
      learn: answer => {
        const share: Vector3 = [answer[0]!, answer[1]!, answer[2]!];
        this.shares.set(name, { share, exact: side >= EXACT_SIDE });
        block.data.set([...share, 1], GalaxyColour.float('escape'));
      },
    };
    this.held.set(matter, block);
    return block;
  }
}
