import { sat, smooth } from '../../../../makers/land/terrain/noise';

export type Habit = 'evergreen' | 'deciduous' | 'annual' | 'dormant' | 'migratory' | 'active';
export interface Year { readonly monthlyWarmthC: readonly number[]; readonly monthlyRainMm: readonly number[] }
export interface Leafage { readonly leaf: number; readonly turned: number; readonly growth: number }

// source: PRIOR, buds break as a fortnight passes 4 to 12 C and leaves turn as it falls from 14 to 6 C (Chuine 2000 for the form)
const BUDS = [4, 12] as const, TURNS = [6, 14] as const;
// source: PRIOR, plants of dry seasons stand bare below some 15 mm of rain a month and in full leaf above 60 mm
const DRY = [15, 60] as const;
// source: PRIOR, frost ends at about 3 C of the month, growth is full at 12 C
const GROWING = [3, 12] as const;

export function monthly(values: readonly number[], yearPhase: number): number {
  const at = ((yearPhase % 1) + 1) % 1 * values.length - 0.5, from = Math.floor(at), part = at - from, n = values.length;
  return values[((from % n) + n) % n]! * (1 - part) + values[(from + 1) % n]! * part;
}

export function seasonOf(habit: Habit, year: Year, yearPhase: number): Leafage {
  const warm = monthly(year.monthlyWarmthC, yearPhase), trend = monthly(year.monthlyWarmthC, yearPhase + 1 / 24) - monthly(year.monthlyWarmthC, yearPhase - 1 / 24);
  const rain = monthly(year.monthlyRainMm, yearPhase), watered = smooth(DRY[0], DRY[1], rain);
  const growth = smooth(GROWING[0], GROWING[1], warm) * (0.25 + 0.75 * watered);
  if (habit === 'deciduous') {
    const cooling = sat(-trend), buds = smooth(BUDS[0], BUDS[1], warm), turned = sat(cooling * 4) * smooth(TURNS[1], TURNS[0], warm);
    const dryBare = Math.min(...year.monthlyWarmthC) > TURNS[1] ? 1 - watered : 0;
    return { leaf: sat(buds * (1 - 0.95 * smooth(0.55, 1, turned)) * (1 - 0.9 * dryBare)), turned, growth };
  }
  if (habit === 'annual') return { leaf: growth, turned: sat(-trend * 4) * (1 - growth), growth };
  return { leaf: 1, turned: 0, growth };
}
