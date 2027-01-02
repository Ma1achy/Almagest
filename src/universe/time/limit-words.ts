import { unhandled } from '../../core/result';

export type TimeLimitFault =
  | { readonly kind: 'before-beginning'; readonly askedGyr: number }
  | { readonly kind: 'beyond-law'; readonly law: 'cosmology' | 'galaxy-evolution' | 'stellar-evolution'; readonly askedGyr: number; readonly validFromGyr: number; readonly validToGyr: number };
export type DarkTime = TimeLimitFault | { readonly kind: 'before-first-stars'; readonly askedGyr: number };

export function timeLimitWords(error: DarkTime): string {
  switch (error.kind) {
    case 'before-beginning': return 'That is before the universe began';
    case 'before-first-stars': return 'The first stars have not formed yet';
    case 'beyond-law': return `The laws here hold from ${error.validFromGyr.toPrecision(3)} to ${error.validToGyr.toPrecision(3)} billion years`;
    default: return unhandled(error);
  }
}
