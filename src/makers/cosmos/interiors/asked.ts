import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';

export interface Asked {
  readonly args: readonly string[];
  readonly address: string | null;
  readonly moment: Moment;
  readonly take: Take;
}

export type AskedFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export const usage = (say: string): Result<never, AskedFault> => failed({ kind: 'usage', say });

export function bodyAddress(asked: Asked, verb: string): Result<string, AskedFault> {
  const address = asked.args[0] && asked.args[0] !== 'here' ? asked.args[0] : asked.address;
  return address ? succeeded(address) : usage(`Give the address of a planet or moon, as in ${verb} 10/273/448/247/0>11/0/0/0/39>A1, or visit one first`);
}
