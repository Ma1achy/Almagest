/**
 * Where a star-forming complex is born: a dense clump of the gas the march
 * draws. molecularSite places slots by H2 mass (arms, radial profile, star
 * formation per area). Within a cloud spacing of that site the birthplace is
 * drawn with probability density n / t_ff ~ n^1.5 (constant efficiency per
 * free-fall time, Krumholz & McKee 2005 [R]), n = mean gas x the scene's own
 * dust field, coarse to fine. Each slot still forms one complex, so nothing
 * above that scale changes.
 */
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { vtDustField } from '../../volume/fill-tables';
import { sceneShear } from '../dust/scene-shear';
import { dustField, type DustFieldParams, type ShearFn } from '../dust/field';
import type { AnalyticDiscGas } from './gas-field';
import { random } from './clouds';
import { verticalAt } from './vertical';

type V3 = [number, number, number];
interface Level { n: number; scatter: number; width: number; height?: number }
/** Candidates, their scatter (pc) and the footprint (pc) the field is read at. The first scatter is half the spacing of
 * giant clouds [A: about 250 pc]; the last footprint is a dense clump. */
const LEVELS: Level[] = [{ n: 48, scatter: 120, width: 16 }, { n: 24, scatter: 16, width: 5 }, { n: 16, scatter: 5, width: 1.5 }];

export function sceneDust(ctx: GalaxyStructureContext): DustFieldParams {
  const f = vtDustField(ctx, ctx.params, true);
  return { topPeriod: f[0]!, ratio: f[1]!, shear: f[2]!, vertical: f[3]!, strength: f[4]!, core: f[5]!, regime: f[6]!,
    phase: [f[8]!, f[9]!, f[10]!], turn: sceneShear(ctx) } as unknown as DustFieldParams;
}

/** Draw a dense place near `from`. The candidates already follow the mean gas; the field's own mean is one. */
export function clump(dust: DustFieldParams, seed: number, id: number, from: V3, pc: number, levels: readonly Level[]): V3 {
  let p = from, lane = 100;
  for (const { n, scatter, width, height = scatter } of levels) {
    const o = p;
    let sum = 0;
    for (let j = 0; j < n; j++, lane += 5) {
      const u = (a: number) => random(seed, id, lane + a), g = Math.sqrt(-2 * Math.log(Math.max(1e-9, u(0)))) * scatter * pc;
      const t = 2 * Math.PI * u(1);
      const h = Math.sqrt(-2 * Math.log(Math.max(1e-9, u(2)))) * Math.cos(2 * Math.PI * u(3)) * height * pc;
      const c: V3 = [o[0] + g * Math.cos(t), o[1] + g * Math.sin(t), o[2] + h];
      const w = dustField(dust, null, c, width * pc, (dust as { turn?: ShearFn }).turn) ** 1.5;
      sum += w;
      if (u(4) * sum < w) p = c;
    }
  }
  return p;
}

interface Births { dust: string; at: Map<string, V3> }
const cache = new WeakMap<AnalyticDiscGas, Births>();

/** Scene position of the birth clump. r in kpc, phi in the disc plane. Fixed per slot and generation. */
export function birthplace(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, dust: DustFieldParams, slot: number, generation: number, r: number, phi: number): V3 {
  const field = JSON.stringify(dust), key = `${slot}.${generation}.${r}.${phi}`;
  let births = cache.get(gas);
  if (births?.dust !== field) cache.set(gas, births = { dust: field, at: new Map() });
  const known = births.at.get(key);
  if (known) return known;
  const seed = gas.frame.params.seed >>> 0, pc = 1 / (1000 * gas.kpcPerUnit), id = 65536 * (generation + 16) + slot;
  const height = verticalAt(gas.tables.vertical, r).H2.rms, radius = r / gas.kpcPerUnit;
  const p = clump(dust, seed, id, [radius * Math.cos(phi), radius * Math.sin(phi), evalYoungMidplaneZ(ctx, radius, phi)], pc,
    LEVELS.map((l, k) => k ? l : { ...l, height: Math.min(l.scatter, height) }));
  births.at.set(key, p);
  return p;
}
