/** The plants by name, as tools/flora/paints.ts wrote them down: size, triangles by level, materials. */
import paints from '../../engine/matter/paints.json';

export type PlantId = keyof typeof paints.plants;
export interface PlantSlot { of: string; gone?: string; /** The same in autumn, where they differ. */ autumn?: string; autumnGone?: string; name: string; rough: number; thin: boolean; tint: [number, number, number] | null; area: number; high: number }
export interface Plant { high: number; low: number; /** Holds every form, m from its foot. */ reach: number; /** Of the largest form, far to near. */ tris: number[]; /** Largest first, four at most. */ slots: PlantSlot[] }
export const PLANT = paints.plants as unknown as Record<PlantId, Plant>;
