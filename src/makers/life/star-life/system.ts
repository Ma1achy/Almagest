export type RuleWorld = {
  readonly au: number;
  readonly mass: number;
  readonly p: number;
  readonly co2: number;
  readonly n2: number;
  readonly ch4?: number;
  readonly g: number;
  readonly wet: boolean;
  readonly R: number;
} & ({ readonly carbonKg: number; readonly mu?: never } | { readonly carbonKg?: never; readonly mu: number });

export interface RuleStar {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly L: number;
  readonly M: number;
  readonly Rs: number;
  readonly T: number;
  readonly gas?: number;
  readonly worlds: readonly RuleWorld[];
}

// source: Solar System reference planets (Mercury, Venus, Earth, Mars) in SI/bar units for checks against cloud/star-life.
export const SOL: RuleStar = {
  id: 1,
  x: 0,
  y: 0,
  z: 0,
  L: 1,
  M: 1,
  Rs: 1,
  T: 5772,
  worlds: [
    { au: 0.387, mass: 0.055, p: 1e-14, co2: 0, n2: 0, mu: 30, g: 3.7, wet: false, R: 2.44e6 },
    { au: 0.723, mass: 0.815, p: 92, co2: 0.965, n2: 0.035, mu: 43.4, g: 8.87, wet: false, R: 6.052e6 },
    { au: 1, mass: 1, p: 1.013, co2: 0.00042, n2: 0.78, mu: 28.97, g: 9.81, wet: true, R: 6.371e6 },
    { au: 1.524, mass: 0.107, p: 0.0061, co2: 0.95, n2: 0.028, mu: 43.3, g: 3.72, wet: false, R: 3.39e6 },
  ],
};
