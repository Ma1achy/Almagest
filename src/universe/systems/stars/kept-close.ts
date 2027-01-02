export interface KeptClose { readonly name: string; readonly massSuns: readonly [number, number]; readonly apartSunRadii: number; readonly ageGyr: number }
// source: chosen here, one pair that winds bring together and one whose first star swells over the other
export const CLOSE_PAIRS = {
  'contact-pair': { name: 'Two small stars drawn into contact', massSuns: [1, .6], apartSunRadii: 4, ageGyr: 4 },
  'envelope-pair': { name: 'A giant that swallows its companion', massSuns: [1.6, .4], apartSunRadii: 300, ageGyr: 2 },
  'envelope-merger': { name: 'A giant and a companion too small to lift its envelope', massSuns: [1.6, .2], apartSunRadii: 150, ageGyr: 2 },
} as const satisfies Record<string, KeptClose>;
export type ClosePairName = keyof typeof CLOSE_PAIRS;
export const isClosePair = (x: unknown): x is ClosePairName => typeof x === 'string' && Object.hasOwn(CLOSE_PAIRS, x);
