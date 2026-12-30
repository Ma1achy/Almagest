import type { Common } from '../common';
import type { Moment } from '../time/clock';
import type { Take } from './faces';

export interface Question {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
  readonly take: Take;
}
