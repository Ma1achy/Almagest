import type { Result } from '../../core/result';
import type { SaveFault } from '../../names/saving/fault';
import type { ChangeShelf } from '../../names/change/shelf';
import type { universeOf } from '../../core/random/universe';
import type { WorldFace } from '../../session/world-face';
import type { fromFile, Made, randomSeed, STARTING, toFile, Universes } from '../universe/list';

export interface PageWorld extends WorldFace {
  shelf: Universes;
  readonly universes: { first: Made; starting: typeof STARTING; seedOf: typeof universeOf; random: typeof randomSeed; toFile: typeof toFile; fromFile: typeof fromFile };
  entered: number;
  enter(id: number): Result<{ reloads: boolean }, SaveFault>;
  keep(): Result<void, SaveFault>;
  restore(view: ReturnType<WorldFace['saved']>, slot?: number): boolean;
  madeHere(): Made | undefined;
  changeShelf(): Promise<ChangeShelf>;
  readonly leaving?: boolean;
}
