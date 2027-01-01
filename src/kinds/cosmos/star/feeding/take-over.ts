import { BoundedMap } from '../../../../core/memory/cache';
import type { Seconds, UnitInterval } from '../../../../core/units';
import { passes, type Passing } from '../../../../engine/run/level/passing';
import type { FlowMade } from './flow';
import type { StarMaps } from './star';

export interface FedLook { readonly name: string; readonly isCoarse?: boolean; readonly maps?: { readonly star: StarMaps; readonly flow: FlowMade } }
export const APART: FedLook = { name: 'apart' };
export interface Turn { stands: FedLook; comes?: FedLook; share: UnitInterval }

// source: OURS, a picture of a star takes several frames, so a share moves on only once a picture with the last one has been seen; one pair passes at a time
export class TakeOver {
  private readonly turns = new BoundedMap<string, Turn>(16);
  private passes?: string;

  get moving(): boolean { return this.passes !== undefined; }
  get told(): string {
    const turn = this.passes === undefined ? undefined : this.turns.peek(this.passes);
    return turn?.comes ? `${this.passes} ${turn.comes.name} ${turn.share}` : '';
  }
  get share(): UnitInterval { return (this.passes === undefined ? undefined : this.turns.peek(this.passes))?.share ?? 0; }

  step(passing: Passing | undefined, beforeS?: Seconds): void {
    const turn = this.passes === undefined ? undefined : this.turns.peek(this.passes);
    if (!turn?.comes) { this.passes = undefined; return; }
    turn.share = passes(passing, turn.share, 1, beforeS);
    if (turn.share < 1) return;
    turn.stands = turn.comes;
    turn.comes = undefined;
    turn.share = 0;
    this.passes = undefined;
  }

  of(address: string, wanted: FedLook | undefined): Turn {
    const turn = this.turns.get(address);
    if (!turn) {
      const first: Turn = { stands: wanted ?? APART, share: 0 };
      this.turns.set(address, first);
      return first;
    }
    const isWorse = wanted?.isCoarse && turn.stands.maps && !turn.stands.isCoarse;
    if (wanted && !isWorse && !turn.comes && wanted.name !== turn.stands.name && !this.moving) {
      turn.comes = wanted;
      this.passes = address;
    }
    return turn;
  }
}
