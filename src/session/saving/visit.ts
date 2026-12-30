import type { Result } from '../../core/result';
import type { ChangeValue } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { VerbAsk, VerbFault } from '../plug/contract';

export interface SavingVisit {
  readonly changes: UniverseChanges;
  moved(): void;
  undo(): boolean;
  redo(): boolean;
  fly?(key: string): boolean | Promise<boolean>;
  open?(input: string): Promise<Result<unknown, VerbFault>>;
  change?(address: string, key: string, value: ChangeValue): Promise<Result<void, VerbFault>>;
  editBody?(path: string, raw: string): Promise<Result<unknown, VerbFault>>;
  universes?(args: readonly string[]): Promise<Result<unknown, VerbFault>>;
}

export interface SavingRequest extends VerbAsk {
  readonly saving?: SavingVisit;
}
