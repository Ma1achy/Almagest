import { broken } from '../../../../core/result';
import paints from '../../../../core/physics/light/colour/paints.json';

export type PlantId = keyof typeof paints.plants;
export interface PlantSlot {
  of: string;
  gone?: string;
  autumn?: string;
  autumnGone?: string;
  name: string;
  rough: number;
  thin: boolean;
  tint: [number, number, number] | null;
  area: number;
  high: number;
}
export interface Plant {
  high: number;
  low: number;
  reach: number;
  tris: number[];
  slots: PlantSlot[];
}

function readTint(tint: readonly number[] | null): [number, number, number] | null {
  if (tint === null) return null;
  if (tint.length !== 3) broken(`expected 3 tint channels, got ${tint.length}`);
  return [tint[0]!, tint[1]!, tint[2]!];
}

function readPlants(): Record<PlantId, Plant> {
  const out = {} as Record<PlantId, Plant>;
  for (const id of Object.keys(paints.plants) as PlantId[]) {
    const raw = paints.plants[id];
    out[id] = {
      high: raw.high,
      low: raw.low,
      reach: raw.reach,
      tris: [...raw.tris],
      slots: raw.slots.map(slot => ({
        ...slot,
        tint: readTint(slot.tint),
      })),
    };
  }
  return out;
}

export const PLANT: Record<PlantId, Plant> = readPlants();
