import { profileMs } from '../../../core/tape/profile';

export interface HomeMove { readonly atMs: number; readonly from: string; readonly to: string }
const KEPT = 32;

export class HomeMoves {
  private now?: string;
  readonly moves: HomeMove[] = [];
  constructor(private readonly clockMs: () => number = profileMs) {}
  see(address: string) {
    const from = this.now;
    if (from === address) return;
    this.now = address;
    if (from === undefined) return;
    this.moves.push({ atMs: this.clockMs(), from, to: address });
    if (this.moves.length > KEPT) this.moves.shift();
  }
}

const named = (address: string) => address || 'the web of galaxies';
export const homeSays = ({ from, to }: HomeMove, when: string) => `home changed ${when} from ${named(from)} to ${named(to)}`;
