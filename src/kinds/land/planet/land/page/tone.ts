import { reflectance, type Substance } from '../../../../../makers/land/planet-sites/land/spectra';
import { PAINT_UM } from '../../../../../makers/land/planet-sites/land/paint';
import { isMixture } from '../../../../../core/physics/matter/substances/tables/mixtures';
import { mixed } from '../../../../../makers/land/terrain/patterns/light';

const known = new Map<string, readonly number[]>();
const sum = (light: readonly number[]) => light.reduce((a, b) => a + b, 0);

/** The light that each soil of a page sends back, over the three bands that grounds are painted in. */
export function soilsSend(names: readonly string[]): readonly number[] {
  const key = names.join();
  const held = known.get(key) ?? names.map(name => sum(isMixture(name) ? mixed(name) : PAINT_UM.map(um => reflectance(name as Substance, um))));
  known.set(key, held);
  return held;
}
