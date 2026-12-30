import type { Doing, Role } from '../../../makers/built/settlements/people/dweller-face';

export interface Clock { readonly hour: number; readonly day: number; readonly feast: boolean }
export interface Shifts { readonly count: number; readonly night: number }

// source: OURS, one feast day in nine
export const FEAST_EVERY = 9;
const PLACES: Readonly<Partial<Record<Role, Doing>>> = { field: 'field', water: 'water', workshop: 'workshop', mill: 'mill', works: 'works', orbit: 'orbit', market: 'market', road: 'road', watch: 'watch' };

export function shiftsOf(role: Role, trade: string | null, inWater: boolean): Shifts {
  if (role === 'watch') return { count: 1, night: 1 };
  if (role === 'works' || role === 'orbit') return { count: 3, night: 1 };
  if (trade === 'bake' || inWater && trade === 'fish') return { count: 4, night: 1 };
  return { count: 1, night: 0 };
}

export function doingOf(role: Role, shift: number, shifts: Shifts, { hour, feast }: Clock): Doing {
  const night = shifts.night > 0 && shift < shifts.night;
  if (night) return hour >= 22 || hour < 6 ? PLACES[role] ?? 'home' : hour >= 8 && hour < 16 ? 'rest' : 'home';
  if (hour >= 22 || hour < 6) return 'rest';
  if (feast && hour >= 17) return 'feast';
  if (role === 'child') return hour < 8 ? 'home' : hour < 12 ? 'learn' : 'play';
  if (role === 'elder' || role === 'home') return hour >= 12 && hour < 13 ? 'market' : 'home';
  const late = shifts.count === 3 && shift === 2;
  if (late) return hour >= 14 ? PLACES[role]! : 'home';
  if (hour < 7 || hour >= 17 && hour < 18) return 'road';
  if (hour >= 18) return 'home';
  return PLACES[role]!;
}
