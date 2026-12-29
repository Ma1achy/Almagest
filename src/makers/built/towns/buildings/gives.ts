import type { TownPlot } from '../../settlements/town';
import type { ContactSolid } from '../../../life/creatures/growth/builders';

export interface Room { readonly id: string; readonly use: string; readonly floor: number; readonly doors: readonly string[]; readonly areaM2: number }
export interface Building { readonly plot: TownPlot; readonly design: string; readonly rooms: readonly Room[]; readonly solids: readonly ContactSolid[]; readonly repairShare: number }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly buildings: Face<Building> }
}
