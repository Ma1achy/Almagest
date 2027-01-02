import list from './faults.json';

export interface KnownFault {
  readonly id: string;
  readonly symptom: string;
  readonly signs: readonly string[];
  readonly checks: readonly string[];
  readonly cause: string;
  readonly mend: string;
  readonly commits: readonly string[];
  readonly tests: readonly string[];
}
export const KNOWN: readonly KnownFault[] = list;

const shortly = ({ id, cause, mend, commits }: KnownFault) => ({ id, cause, mend: mend || 'open', commits });
export const knownIn = (says: string) => KNOWN.filter(({ signs }) => signs.some(sign => new RegExp(sign, 'i').test(says))).map(shortly);

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);
export function knownBy(symptom: string): KnownFault[] {
  const asked = wordsOf(symptom);
  return KNOWN.map(fault => ({ fault, shared: [...wordsOf([fault.symptom, fault.cause, ...fault.checks].join(' '))].filter(word => asked.has(word)).length }))
    .filter(({ shared }) => shared).sort((a, b) => b.shared - a.shared).map(({ fault }) => fault);
}
