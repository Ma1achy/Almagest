import { broken, failed, succeeded, type Result } from '../../../../core/result';

// source: IUPAC standard atomic weights (2021), matching src/universe/elements.ts and planet-elements/minerals.ts
export const STUFF_ATOMIC_MASS_U = {
  H: 1.008, He: 4.0026, Li: 6.94, C: 12.011, N: 14.007, O: 15.999, Ne: 20.180,
  Na: 22.990, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45,
  Ar: 39.948, K: 39.098, Ca: 40.078, Ti: 47.867, Fe: 55.845, Ni: 58.693,
  Cu: 63.546, Zn: 65.38, Nb: 92.906, Au: 196.967, Pb: 207.2, Th: 232.04, U: 238.03,
} as const;

export type StuffElement = keyof typeof STUFF_ATOMIC_MASS_U;
export const STUFF_ELEMENTS = Object.keys(STUFF_ATOMIC_MASS_U) as readonly StuffElement[];
export type ElementShares = Readonly<Record<StuffElement, number>>;

export type BondingRegime =
  | 'metal'
  | 'covalent-dense'
  | 'oxide-silicate'
  | 'sulphide-halide'
  | 'volatile-ice'
  | 'organic';

export type FormulaFault =
  | { readonly kind: 'empty-formula' }
  | { readonly kind: 'invalid-token'; readonly formula: string; readonly token: string }
  | { readonly kind: 'unknown-element'; readonly formula: string; readonly symbol: string }
  | { readonly kind: 'non-positive-count'; readonly formula: string; readonly token: string };

const ZERO_ELEMENTS: ElementShares = {
  H: 0, He: 0, Li: 0, C: 0, N: 0, O: 0, Ne: 0,
  Na: 0, Mg: 0, Al: 0, Si: 0, P: 0, S: 0, Cl: 0,
  Ar: 0, K: 0, Ca: 0, Ti: 0, Fe: 0, Ni: 0,
  Cu: 0, Zn: 0, Nb: 0, Au: 0, Pb: 0, Th: 0, U: 0,
};

export const emptyElementShares = (): Record<StuffElement, number> => ({ ...ZERO_ELEMENTS });

export function normalizeElementShares(partial: Partial<Record<StuffElement, number>>): ElementShares {
  const out = emptyElementShares();
  let sum = 0;
  for (const symbol of STUFF_ELEMENTS) {
    const share = partial[symbol] ?? 0;
    if (share > 0 && Number.isFinite(share)) {
      out[symbol] = share;
      sum += share;
    }
  }
  if (!(sum > 0)) return out;
  for (const symbol of STUFF_ELEMENTS) out[symbol] /= sum;
  return out;
}

export function mixElementShares(parts: readonly { readonly elements: ElementShares; readonly massShare: number }[]): ElementShares {
  const out = emptyElementShares();
  let total = 0;
  for (const part of parts) {
    if (!(part.massShare > 0)) continue;
    total += part.massShare;
    for (const symbol of STUFF_ELEMENTS) out[symbol] += part.massShare * part.elements[symbol];
  }
  if (!(total > 0)) return out;
  for (const symbol of STUFF_ELEMENTS) out[symbol] /= total;
  return normalizeElementShares(out);
}

export function parseChemicalFormula(formula: string): Result<ElementShares, FormulaFault> {
  const trimmed = formula.trim();
  if (!trimmed) return failed({ kind: 'empty-formula' });
  const counts = emptyElementShares();
  for (const token of trimmed.split(/\s+/)) {
    const match = /^([A-Z][a-z]?)(\d*(?:\.\d+)?)$/.exec(token);
    if (!match) return failed({ kind: 'invalid-token', formula, token });
    const symbol = match[1]!;
    if (!Object.hasOwn(STUFF_ATOMIC_MASS_U, symbol)) {
      return failed({ kind: 'unknown-element', formula, symbol });
    }
    const count = match[2] ? Number(match[2]) : 1;
    if (!(count > 0 && Number.isFinite(count))) {
      return failed({ kind: 'non-positive-count', formula, token });
    }
    const elem = symbol as StuffElement;
    counts[elem] += count * STUFF_ATOMIC_MASS_U[elem];
  }
  return succeeded(normalizeElementShares(counts));
}

export function formulaElements(formula: string): ElementShares {
  const parsed = parseChemicalFormula(formula);
  if (!parsed.ok) return broken(`valid chemical formula '${formula}': ${parsed.error.kind}`);
  return parsed.value;
}
