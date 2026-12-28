import type { Plug } from '../../src/session/plug/contract';
export function plugFiles(root: string): string[];
export function readPlugs(root?: string): Promise<Plug[]>;
