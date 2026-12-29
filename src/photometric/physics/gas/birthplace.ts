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
import { dustField, dustPoint, type DustFieldParams, type ShearFn } from '../dust/field';
import type { Drawn } from '../dust/gamer';
import { GAS_TABLE } from '../dust/gas-maps';
import type { AnalyticDiscGas } from './gas-field';
import { random } from './clouds';
import { verticalAt } from './vertical';

type V3 = [number, number, number];
interface Level { n: number; scatter: number; width: number; height?: number }
/** Candidates, their scatter (pc) and the footprint (pc) the field is read at. The first scatter is half the spacing of
 * giant clouds [A: about 250 pc]; the last footprint is a dense clump. */
export const LEVELS: Level[] = [{ n: 48, scatter: 120, width: 16 }, { n: 24, scatter: 16, width: 5 }, { n: 16, scatter: 5, width: 1.5 }];

/** The field's parameters, its shear and the height of the warped midplane it hangs on. */
export interface SceneDust extends DustFieldParams { turn: ShearFn; plane(x: number, y: number): number }
export function sceneDust(ctx: GalaxyStructureContext): SceneDust {
  const f = vtDustField(ctx, ctx.params, true, ctx.gas ? layerRows(ctx.gas) : undefined);
  return { topPeriod: f[0]!, ratio: f[1]!, shear: f[2]!, vertical: f[3]!, strength: f[4]!, core: f[5]!, regime: 1, drive: [f[6]!, f[7]!],
    phase: [f[8]!, f[9]!, f[10]!], flat: f[11] === 1, rise: Math.max(0, -f[11]!), lanes: f[31]! > 0, turn: sceneShear(ctx)!, plane: (x, y) => evalYoungMidplaneZ(ctx, Math.hypot(x, y), Math.atan2(y, x), x, y) };
}

/** The molecular layer's height where fill-tables.ts eddyDrive reads it in the gas map's parameters (gas-maps.ts prepareGasMaps). */
function layerRows(gas: AnalyticDiscGas) {
  const g = new Float32Array(4 * (4 + 2 * GAS_TABLE)), k = gas.kpcPerUnit, r0 = .02, span = Math.log(gas.tables.maxR / r0);
  g[0] = r0 / k; g[1] = span;
  for (let i = 0; i < GAS_TABLE; i++) g[4 * (4 + 2 * i)] = verticalAt(gas.tables.vertical, r0 * Math.exp(span * (i + .5) / GAS_TABLE)).H2.rms / 1000 / k;
  return g;
}

/** The dust pattern at a point of the galaxy, as the march reads it. */
export const sceneField = (dust: SceneDust) => (p: V3, width: number, drawn?: Drawn) => {
  const plane = dust.flat ? 0 : dust.plane(p[0], p[1]);
  return dustField(dust, null, dustPoint(p, p[2] - plane, dust.rise), width, dust.turn, undefined, drawn && { ...drawn, at: dustPoint(drawn.at, drawn.at[2] - plane, dust.rise) });
};

/** Draw a dense place near `from`. The candidates already follow the mean gas; the field's own mean is one. Points are (x, y, height above the midplane). */
export function clump(dust: SceneDust, seed: number, id: number, from: V3, pc: number, levels: readonly Level[],
  density: (p: V3, width: number) => number = (p, width) => dustField(dust, null, dustPoint(p, p[2], dust.rise), width, dust.turn)): V3 {
  let p = from, lane = 100;
  for (const { n, scatter, width, height = scatter } of levels) {
    const o = p;
    let sum = 0;
    for (let j = 0; j < n; j++, lane += 5) {
      const u = (a: number) => random(seed, id, lane + a), g = Math.sqrt(-2 * Math.log(Math.max(1e-9, u(0)))) * scatter * pc;
      const t = 2 * Math.PI * u(1);
      const h = Math.sqrt(-2 * Math.log(Math.max(1e-9, u(2)))) * Math.cos(2 * Math.PI * u(3)) * height * pc;
      const c: V3 = [o[0] + g * Math.cos(t), o[1] + g * Math.sin(t), o[2] + h];
      const w = density(c, width * pc) ** 1.5;
      sum += w;
      if (u(4) * sum < w) p = c;
    }
  }
  return p;
}

interface Births { dust: string; at: Map<string, V3> }
const cache = new WeakMap<AnalyticDiscGas, Births>();

/** Scene position of the birth clump. r in kpc, phi in the disc plane, share: height of births over that of the H2 (nebular/census.ts). Fixed in the disc per slot and generation. */
export function birthplace(gas: AnalyticDiscGas, dust: SceneDust, slot: number, generation: number, r: number, phi: number, share = 1): V3 {
  const field = JSON.stringify(dust), key = `${slot}.${generation}.${r}.${phi}${share === 1 ? '' : `.${share}`}`;
  let births = cache.get(gas);
  if (births?.dust !== field) cache.set(gas, births = { dust: field, at: new Map() });
  const placed = (p: V3): V3 => [p[0], p[1], p[2] + dust.plane(p[0], p[1])];
  const known = births.at.get(key);
  if (known) return placed(known);
  const seed = gas.frame.params.seed >>> 0, pc = 1 / (1000 * gas.kpcPerUnit), id = 65536 * (generation + 16) + slot;
  const height = share * verticalAt(gas.tables.vertical, r).H2.rms, radius = r / gas.kpcPerUnit;
  const p = clump(dust, seed, id, [radius * Math.cos(phi), radius * Math.sin(phi), 0], pc,
    LEVELS.map((l, k) => k ? l : { ...l, height: Math.min(l.scatter, height) }));
  births.at.set(key, p);
  return placed(p);
}
