import { atomicMassU as atom, totalMass, type Inventory } from '../../../../universe/elements';

// source: Larimer 1975 Geochim. Cosmochim. Acta 39, 389 and Bond, O'Brien & Lauretta 2010 ApJ 715, 1050: where carbon outnumbers oxygen, silicon goes to carbide and the carbon left over stays free.
export const carbonToOxygen = (mix: Inventory): number => mix.O > 0 ? (mix.C / atom.C) / (mix.O / atom.O) : mix.C > 0 ? Infinity : 0;
export const isCarbonRich = (mix: Inventory) => carbonToOxygen(mix) > 1;

export interface CarbonShares { readonly silicate: number; readonly carbide: number; readonly free: number }

export function carbonShares(mantle: Inventory): CarbonShares {
  const total = totalMass(mantle);
  const siliconUsed = Math.min(mantle.Si, mantle.C * atom.Si / atom.C);
  const carbonUsed = siliconUsed * atom.C / atom.Si;
  const carbide = siliconUsed + carbonUsed, free = Math.max(0, mantle.C - carbonUsed);
  return { silicate: Math.max(0, total - carbide - free) / total, carbide: carbide / total, free: free / total };
}
