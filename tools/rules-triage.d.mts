import type { Listed, Place, Rule } from './rules.mjs';

export type ReachKind = 'new' | 'old-only' | 'unreached';
export interface TriagedRule extends Listed {
  file: string;
  line: number;
  reach: ReachKind;
  mend: string;
}
export interface KindCounts {
  total: number;
  new: number;
  'old-only': number;
  unreached: number;
  rename: number;
  'take apart': number;
  'delete with the old engine': number;
}
export const NEW_ENTRIES: string[];
export const OLD_ENTRIES: string[];
export function triageRules(
  files: ReadonlyMap<string, string>,
  list: readonly Listed[],
  found: readonly Place[],
): {
  totals: { total: number; new: number; 'old-only': number; unreached: number };
  byKind: Partial<Record<Rule, KindCounts>>;
  byMend: Record<string, number>;
  rows: TriagedRule[];
};
