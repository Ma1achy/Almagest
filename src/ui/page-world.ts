import type { ChangeShelf } from '../names/change-shelf';
import type { universeOf } from '../names/universe';
import type { WorldFace } from '../session/world-face';
import type { fromFile, Made, randomSeed, STARTING, toFile, Universes } from './universes';

export interface PageWorld extends WorldFace {
  shelf: Universes;
  readonly universes: { first: Made; starting: typeof STARTING; seedOf: typeof universeOf; random: typeof randomSeed; toFile: typeof toFile; fromFile: typeof fromFile };
  entered: number;
  madeHere(): Made | undefined;
  changeShelf(): Promise<ChangeShelf>;
  readonly leaving?: boolean;
  readonly history: { forget(): void; undo(): void };
}
