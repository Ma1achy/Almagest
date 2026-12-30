// source: lensing study cluster.py / tools/measure/lens/truth/truth_path.py
import { Table } from '../../../../../core/memory/table';
import { defaultCosmology } from '../../../../../core/physics/cosmology';
import data from './clusters.json';

export type ClusterId = 'cluster' | 'dark' | 'ring' | 'arc';
interface Kept {
  name: string;
  far: number;
  layers: number[];
  wide: { at: number[]; q: number; axis: number[]; terms: number[][] }[];
  light: number[][];
  seed: number;
  dens: number;
  lum: number;
  wide_arcsec: number;
  exposure: number }
export const ARCSEC = Math.PI / 648000;
const from = (name: string) => (data as Kept[]).find(k => k.name === name)!;
const OWN = (off: number) => [off, .3 * off, 2, .10, 9500, 1.5, .7];
export const CLUSTERS: Record<ClusterId, { kept: Kept; own?: number[] }> = {
  cluster: { kept: from('cluster') },
  dark: { kept: from('dark') },
  ring: { kept: from('ring'), own: OWN(.03) },
  arc: { kept: from('ring'), own: OWN(.40) } };

const HEAD = new Table('CLUSTER_HEAD', {
  count: ['masses:u32', 'lights:u32', 'planes:u32', 'seed:u32'],
  wide: ['density', 'brightness', 'bend', 'hasOwn'],
  layers: 6,
  own: ['x', 'y', 'layer', 'radius'],
  own2: ['temperatureK', 'brightness', 'axisRatio'],
  foreground: ['frequencyRatio'],
} as const);

export interface ClusterRows { mass: Float32Array<ArrayBuffer>; term: Float32Array<ArrayBuffer>; light: Float32Array<ArrayBuffer>; head: Float32Array<ArrayBuffer>; wide: number }
export function clusterRows(id: ClusterId, mass = 1): ClusterRows {
  const { kept: k, own } = CLUSTERS[id], as = 1 / (k.far * ARCSEC), m: number[] = [], t: number[] = [];
  for (const w of k.wide) {
    m.push(w.at[0]! * as, w.at[1]! * as, w.axis[0]!, w.axis[1]!, w.q, t.length / 2, t.length / 2 + w.terms.length, 0);
    for (const [a, s] of w.terms) t.push(a! * as * as * mass / ARCSEC, s! * as);
  }
  const light = k.light.flatMap(([x, y, re, q, ang, b, T]) => [x! * as, y! * as, Math.cos(ang!), Math.sin(ang!), re! * as, q!, b!, T!]);
  const cosmology = defaultCosmology();
  const redshiftOf = (distanceMpc: number) => cosmology.redshiftAtComovingMpc(distanceMpc);
  const referenceDiameterMpc = cosmology.angularDiameterMpc(redshiftOf(k.layers[0]!));
  const layers = k.layers.flatMap(distanceMpc => {
    const z = redshiftOf(distanceMpc);
    const angularScale = referenceDiameterMpc / cosmology.angularDiameterMpc(z);
    return [1 - k.far / distanceMpc, 1 / (1 + z), angularScale, 0];
  });
  const [x, y, layer, radius, temperatureK, brightness, axisRatio] = own ?? [0, 0, 0, 0, 0, 0, 0];
  const head = HEAD.write({
    count: { masses: k.wide.length, lights: k.light.length, planes: k.layers.length, seed: k.seed },
    wide: { density: k.dens, brightness: k.lum, bend: mass ? 1 : 0, hasOwn: own ? 1 : 0 },
    layers,
    own: { x: x!, y: y!, layer: layer!, radius: radius! },
    own2: { temperatureK: temperatureK!, brightness: brightness!, axisRatio: axisRatio! },
    foreground: { frequencyRatio: 1 / (1 + redshiftOf(k.far)) },
  });
  return { mass: Float32Array.from(m), term: Float32Array.from(t), light: Float32Array.from(light.length ? light : new Array(8).fill(0)), head, wide: k.wide_arcsec * ARCSEC };
}
