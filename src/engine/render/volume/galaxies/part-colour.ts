import { BoundedMap } from '../../../../core/memory/cache';
import type { Vector3 } from '../../../../core/math/vec';
import type { BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation';
import type { VolumeBlock } from '../../picture/volume-store';
import { galaxyColour, type KnownEscape } from './colour';
import { GalaxyColour } from './layout';
import { NEBULA_POINT_FLOATS, type NebulaPoints } from '../nebulae/points';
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
  readonly knots?: Float32Array;
}

export interface Observed {
  readonly revision: number;
  readonly bands: BandObservation;
}

const KNOTS = 5;
// source: OURS, an even ball as wide as a Gaussian, by the mean square of its width on the sky
const BALL_SIGMAS = Math.sqrt(5);
const EXACT_SIDE = 128;
const LIT_SIDE = 256;

function knotPoints(key: string, knots: Float32Array, unitPc: number, watts: Vector3): NebulaPoints {
  const count = knots.length / 5, rows = new Float32Array(NEBULA_POINT_FLOATS * count);
  for (let i = 0; i < count; i++) {
    const from = 5 * i, share = knots[from + 4]!;
    rows.set([knots[from]! * unitPc, knots[from + 1]! * unitPc, knots[from + 2]! * unitPc, BALL_SIGMAS * knots[from + 3]! * unitPc, share * watts[0], share * watts[1], share * watts[2]], NEBULA_POINT_FLOATS * i);
  }
  return { key, count, rows, takenW: [0, 0, 0] };
}

export class GalaxyColours {
  private readonly held = new BoundedMap<string, VolumeBlock>(64);
  private readonly apart = new WeakMap<VolumeBlock, Vector3>();
  private readonly points = new WeakMap<Float32Array, NebulaPoints>();
  private readonly shares = new BoundedMap<string, KnownEscape>(1024);

  of({ galaxy, side, matter: of, mixture, knots }: GalaxyPart, { revision, bands }: Observed): VolumeBlock {
    const matter = knots ? of + '/knots' : of, known = this.held.get(matter);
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
    if (knots) {
      const at = GalaxyColour.float('populations') + 4 * KNOTS;
      this.apart.set(block, [block.data[at]!, block.data[at + 1]!, block.data[at + 2]!]);
      block.data.fill(0, at, at + 3);
    }
    return block;
  }

  knotsOf(part: GalaxyPart, observed: Observed, leavingW: Vector3): NebulaPoints | undefined {
    const { knots, unitPc } = part;
    if (!knots) return undefined;
    const block = this.of(part, observed), share = this.apart.get(block)!, escape = GalaxyColour.float('escape');
    const watts = [0, 1, 2].map(c => leavingW[c]! / Math.max(1e-3, block.data[escape + c]!) * share[c]!) as [number, number, number];
    const key = `${block.key}/${observed.revision}/${watts.map(x => x.toPrecision(3)).join('/')}`, known = this.points.get(knots);
    if (known?.key === key) return known;
    const made = knotPoints(key, knots, unitPc, watts);
    this.points.set(knots, made);
    return made;
  }
}
