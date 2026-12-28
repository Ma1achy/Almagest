import type { BaseBodyDesign } from '../../../../life/creatures/growth/bases';
import type { LimbSums } from '../../../../life/creatures/media';
import { BUSHES, SPECIES } from '../../../../life/flora/growth/species';
import type { Original } from '../../form';
import { KELVIN, nearHome, type Home } from '../near';

const GAS_J_KGK = 287, airOf = (kgM3: number, warmC: number): number => kgM3 * GAS_J_KGK * (warmC + KELVIN);
const home = (coldC: number, warmC: number, pullMs2 = 9.81, airPa = 101325): Home => ({ coldK: coldC + KELVIN, warmK: warmC + KELVIN, pullMs2, airPa });
// source: src/makers/life/fauna/cast/records/dinosaurs/elsewhere/*.body, first lines
const SPANNECKS = home(9, 25, 5.6, airOf(1.37, 17)), KILNBACKS = home(26, 42, 7, airOf(2.5, 34));
const INVENTED: Readonly<Record<string, Home>> = { spanneck: SPANNECKS, ossar: SPANNECKS, reedhorn: SPANNECKS, tallwalker: SPANNECKS, twintail: SPANNECKS, kilnback: KILNBACKS };
const EARTH = home(-10, 32), REEF = home(18, 30), KELP = home(8, 20), VENT = home(2, 18), WINDY = home(-10, 30);
const CLOUDS = { where: 'cloud', causes: {} } as const;

function seaOf({ id }: BaseBodyDesign): Home {
  if (id.includes('vent')) return VENT;
  return id.includes('kelp') ? KELP : REEF;
}
export function homeOfBody(design: BaseBodyDesign, limbs: LimbSums): Pick<Original, 'causes' | 'where'> {
  if (design.sourceKind === 'aloft-kind') return CLOUDS;
  if (design.sourceKind === 'reef-colony') return { where: 'sea', causes: nearHome(seaOf(design)) };
  if (design.sourceKind === 'wind-life') return { causes: nearHome(WINDY) };
  const niche = (SPECIES[design.id] ?? BUSHES[design.id])?.niche;
  if (niche) return { causes: nearHome(home(niche.T - niche.dT, niche.T + niche.dT)) };
  const swimsOnly = !limbs.legs && !limbs.wingM2 && limbs.bladeM2 > 0;
  return { ...swimsOnly && { where: 'sea' }, causes: nearHome(INVENTED[design.id] ?? EARTH) };
}
