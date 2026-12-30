import type { Result } from '../../../../core/result';

export interface LineageWorld {
  readonly seed: number;
  readonly ageGyr: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly pressurePa: number;
  readonly starTempK: number;
  readonly fluxEarth: number;
  readonly luminosity: (ageGyr: number) => number;
  readonly albedo: number;
  readonly greenhouseK: number;
  readonly seaShare: number;
  readonly oxygenShare?: number;
  readonly changes: readonly WorldChange[];
}

export type WorldChange =
  | { readonly kind: 'light'; readonly factor: number; readonly sinceGyr: number }
  | { readonly kind: 'water'; readonly seaShare: number; readonly sinceGyr: number }
  | { readonly kind: 'air'; readonly greenhouseK: number; readonly sinceGyr: number }
  | { readonly kind: 'extinct'; readonly lineage: string; readonly sinceGyr: number };

export type LineageFault =
  | { readonly kind: 'outside-law'; readonly law: string; readonly says: string }
  | { readonly kind: 'nothing-there'; readonly address: string; readonly what: string };
export type LineageAnswer<T> = Result<T, LineageFault>;
