import { HOMES } from '../../../life/alien/site-catalogue/homes';
import type { World } from '../../../life/alien/island-ecology/world';
import { type Home, KELVIN, nearHome } from './near';

const LEAST_SWING = 8;
export const homeOfWorld = (w: World): Home => {
  const swing = Math.max(LEAST_SWING, w.swing);
  return { coldK: w.T - swing + KELVIN, warmK: w.T + swing + KELVIN, pullMs2: w.g, airPa: w.p0, lightWm2: w.stars.reduce((sum, s) => sum + s.flux, 0) };
};
export const causesOn = (world: string) => nearHome(homeOfWorld(HOMES[world]!));
