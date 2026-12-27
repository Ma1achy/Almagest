export type Path = readonly (string | number)[];
export type RecordKind = 'world' | 'creature' | 'plant' | 'building' | 'people' | 'machine' | 'mover';
export type Tint = readonly [red: number, green: number, blue: number];

interface Hanging { readonly group?: string; readonly hangs?: number }
export interface Amount extends Hanging { readonly scale: 'even' | 'factor'; readonly at: readonly Path[]; readonly unit: string; readonly range: readonly [least: number, most: number]; readonly whole?: true }
export interface Light extends Hanging { readonly scale: 'light'; readonly at: readonly Path[]; readonly unit: 'reflectance' | 'radiance'; readonly range: readonly [least: number, most: number] }
export type NumberHandle = Amount | Light;
export interface Choice { readonly at: Path; readonly options: readonly string[] }
export interface Handles {
  readonly numbers: Readonly<Record<string, NumberHandle>>;
  readonly choices: Readonly<Record<string, Choice>>;
  readonly parts: Readonly<Record<string, { readonly fits: string }>>;
}

export const CAUSES = { warmth: 'K', pull: 'm/s2', air: 'Pa', light: 'W/m2', water: 'share of the ground', time: 'Gyr', tech: 'craft' } as const;
export type Cause = keyof typeof CAUSES;
export type Span = readonly [least: number, bestFrom: number, bestTo: number, most: number];
export type Imagined = 'life' | 'peoples';
export type Where = 'ground' | 'sea' | 'cloud' | 'star' | 'space';
export interface Place { readonly where?: Where; readonly causes: Readonly<Partial<Record<Cause, number>>>; readonly imagined: readonly Imagined[] }

export interface Original {
  readonly id: string;
  readonly name: string;
  readonly author: 'owner' | 'hand';
  readonly body: unknown;
  readonly causes: Readonly<Partial<Record<Cause, Span>>>;
  readonly goesWith: readonly string[];
  readonly imagined?: Imagined;
  readonly where?: Where;
  readonly credit?: string;
}

export const RECIPE_VERSION = 1;
export interface Loan { readonly slot: string; readonly from: string; readonly fromSlot: string }
export interface Recipe {
  readonly v: typeof RECIPE_VERSION;
  readonly base: string;
  readonly blended?: { readonly with: string; readonly share: number };
  readonly lent: readonly Loan[];
  readonly numbers: Readonly<Record<string, number | Tint>>;
  readonly choices: Readonly<Record<string, string>>;
}

export interface DesignRecord extends Omit<Original, 'author'>, Handles {
  readonly kind: RecordKind;
  readonly family: string;
  readonly author: Original['author'] | 'grown';
  readonly recipe: Recipe;
  readonly mended: readonly string[];
}
