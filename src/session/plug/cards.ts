import type { Plug } from './contract';

const found = import.meta.glob<Plug>('../../**/plug.ts', { eager: true, import: 'default' });
export const plugs: readonly Plug[] = Object.values(found).sort((a, b) => a.id < b.id ? -1 : 1);
