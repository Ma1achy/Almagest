import type { SavedPlace } from '../names/place';

export type SavedWorldView = SavedPlace & { name: string; when: number };

export interface WorldFace {
  readonly universe: number;
  readonly mode: 'orbit' | 'fly';
  name(): string;
  saved(): SavedWorldView;
  restore(view: SavedWorldView): boolean;
  drift(on: boolean): void;
  comeBack(): void;
  begin(seed: number): Promise<void>;
}
