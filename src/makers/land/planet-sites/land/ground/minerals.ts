import { metalFrostAltitudeM } from '../../../../cosmos/strange/laws';
import type { StrangeChemistry, StrangeWorldRecord } from '../../../../cosmos/strange/record';

export interface SurfaceMinerals {
  bed: string;
  frost?: { mineral: string; aboveM: number };
}

const minerals: Partial<Record<StrangeChemistry, string>> = {
  carbon: 'graphite', iron: 'kamacite', sulphur: 'sulphur', salt: 'salt', gypsum: 'gypsum', 'glass-rain': 'obsidian',
};

export function surfaceMinerals(record: StrangeWorldRecord): SurfaceMinerals | undefined {
  const aboveM = metalFrostAltitudeM(record);
  const bed = minerals[record.chemistry];
  if (aboveM !== null) return { bed: 'basalt', frost: { mineral: 'galena', aboveM } };
  return bed ? { bed } : undefined;
}
