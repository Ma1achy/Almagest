import type { Plug } from './contract';
export function plugFiles(root: string): string[];
export function readPlugs(root?: string): Promise<Plug[]>;
