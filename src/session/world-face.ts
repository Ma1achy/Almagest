import type { SavedPlace } from '../names/place';
import type { Common } from '../universe/common';

export type SavedWorldView = SavedPlace & { name: string; when: number };

export interface WorldFace {
  readonly universe: number;
  readonly mode: 'orbit' | 'fly';
  name(): string;
  saved(): SavedWorldView;
  restore(view: SavedWorldView, fly?: boolean, how?: Common): boolean;
  drift(on: boolean): void;
  comeBack(): void;
  begin(seed: number, start: string, how?: Partial<Common>): Promise<void>;
  readonly common: Common;
}
