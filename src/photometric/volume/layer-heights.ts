import { THIN_HEIGHT_PER_THICK } from '../milky-way';
import { verticalAt } from '../physics/gas/vertical';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';

/** Rms heights of a galaxy's dust (that of its atomic gas) and thin stellar disc at radius r, in its own units; zeros without a gas disc. */
export const layerHeights = (ctx: GalaxyStructureContext) => (r: number): [number, number] => {
  const t = ctx.gas?.tables;
  if (!t) return [0, 0];
  // The stars thin out exponentially with height: rms sqrt 2 of the scale height.
  return [verticalAt(t.vertical, Math.min(r * t.kpcPerUnit, t.maxR)).HI.rms / 1000 / t.kpcPerUnit, Math.SQRT2 * Math.max(THIN_HEIGHT_PER_THICK * ctx.params.thick, 0.015)];
};
