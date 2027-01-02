import type { Take } from './faces';
import type { Moment } from '../time/clock';

export interface AddressedVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly moment: Moment;
  readonly address: string | null;
  readonly take: Take;
}
