/**
 * Birth clumps as in the 23 December showcase: the pattern is read at the height above the galaxy's plane, not above the warped layer,
 * as the accepted look's march reads it (vt-sample.wgsl), so stars are born in the threads that are drawn.
 */
import type { AnalyticDiscGas } from '../../physics/gas/gas-field';
import { clump, LEVELS, type SceneDust } from '../../physics/gas/birthplace';
import { solveVertical, verticalAt, type VerticalTable } from '../../physics/gas/vertical';
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

type V3 = [number, number, number];
interface Births { dust: string; at: Map<string, V3> }
const cache = new WeakMap<AnalyticDiscGas, Births>();
/** The layer's height before the stars' own height has settled it: the old engine looked for births first, and that decides which place wins. */
const first = new WeakMap<AnalyticDiscGas, VerticalTable>();

/** Scene position of the birth clump. r in kpc, phi in the disc plane. Fixed per slot and generation. */
export function birthplace(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, dust: SceneDust, slot: number, generation: number, r: number, phi: number): V3 {
  const field = JSON.stringify(dust), key = `${slot}.${generation}.${r}.${phi}`;
  let births = cache.get(gas);
  if (births?.dust !== field) cache.set(gas, births = { dust: field, at: new Map() });
  const known = births.at.get(key);
  if (known) return known;
  const seed = gas.frame.params.seed >>> 0, pc = 1 / (1000 * gas.kpcPerUnit), id = 65536 * (generation + 16) + slot;
  let table = first.get(gas);
  if (!table) first.set(gas, table = solveVertical(gas.model, gas.tables.profiles));
  const height = verticalAt(table, r).H2.rms, radius = r / gas.kpcPerUnit;
  const p = clump(dust, seed, id, [radius * Math.cos(phi), radius * Math.sin(phi), evalYoungMidplaneZ(ctx, radius, phi)], pc,
    LEVELS.map((l, k) => k ? l : { ...l, height: Math.min(l.scatter, height) }));
  births.at.set(key, p);
  return p;
}
