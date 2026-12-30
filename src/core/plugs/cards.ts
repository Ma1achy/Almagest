import type { ViewCard } from './views';

export interface PlugCard {
  readonly id: string;
  readonly views?: readonly ViewCard[];
  levelViews?(): Promise<readonly string[]>;
}

const found = import.meta.glob<PlugCard>('../../**/plug.ts', { eager: true, import: 'default' });
export const plugCards: readonly PlugCard[] = Object.values(found).sort((a, b) => a.id < b.id ? -1 : 1);
