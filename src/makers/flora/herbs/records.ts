import paints from '../../../core/light/paints.json';

export type PlantId = keyof typeof paints.plants;
export interface PlantSlot { of: string; gone?: string;   autumn?: string; autumnGone?: string; name: string; rough: number; thin: boolean; tint: [number, number, number] | null; area: number; high: number }
export interface Plant { high: number; low: number;   reach: number;   tris: number[];   slots: PlantSlot[] }
export const PLANT = paints.plants as unknown as Record<PlantId, Plant>;
