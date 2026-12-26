/**
 * A rich cluster, or one galaxy, as a lens between us and the galaxies far behind: the scenes of the lensing study's cluster.py. The masses (haloes by twelve terms, members by seven) and the members' light were
 * drawn by the old program from its seed and are kept as it wrote them (engine/light/lens/data/clusters.json, tools/lens/truth_path.py): its own chance numbers cannot be drawn again here. On the chip: engine/light/lens/shaders/cluster.wgsl.
 */
import { termsBend } from './path/terms';
import data from './data/clusters.json';

export type ClusterId = 'cluster' | 'dark' | 'ring' | 'arc';
interface Kept { name: string; far: number; layers: number[]; wide: { at: number[]; q: number; axis: number[]; terms: number[][] }[]; light: number[][]; seed: number; dens: number; lum: number; wide_arcsec: number; exposure: number }
export const ARCSEC = Math.PI / 648000;
const from = (name: string) => (data as Kept[]).find(k => k.name === name)!;
/** The blue galaxy that stands behind the ring galaxy: arcseconds from the line of sight, layer, size, K, light, axis ratio. */
const OWN = (off: number) => [off, .3 * off, 2, .10, 9500, 1.5, .7];
export const CLUSTERS: Record<ClusterId, { kept: Kept; own?: number[] }> = { cluster: { kept: from('cluster') }, dark: { kept: from('dark') }, ring: { kept: from('ring'), own: OWN(.03) }, arc: { kept: from('ring'), own: OWN(.40) } };

export interface ClusterRows { mass: Float32Array<ArrayBuffer>; term: Float32Array<ArrayBuffer>; light: Float32Array<ArrayBuffer>; head: Float32Array<ArrayBuffer>; /** Width of the old picture, radians. */ wide: number }
/** `mass`: times the lens's own; 0 is without bending. */
export function clusterRows(id: ClusterId, mass = 1): ClusterRows {
  const { kept: k, own } = CLUSTERS[id], as = 1 / (k.far * ARCSEC), m: number[] = [], t: number[] = [], head = new Float32Array(48);
  for (const w of k.wide) { m.push(w.at[0]! * as, w.at[1]! * as, w.axis[0]!, w.axis[1]!, w.q, t.length / 2, t.length / 2 + w.terms.length, 0); for (const [a, s] of w.terms) t.push(a! * as * as * mass / ARCSEC, s! * as); }
  const light = k.light.flatMap(([x, y, re, q, ang, b, T]) => [x! * as, y! * as, Math.cos(ang!), Math.sin(ang!), re! * as, q!, b!, T!]);
  new Uint32Array(head.buffer).set([k.wide.length, k.light.length, k.layers.length, k.seed]); head.set([k.dens, k.lum, mass ? 1 : 0, own ? 1 : 0], 4); k.layers.forEach((z, i) => head.set([1 - k.far / z, 0, 0, 0], 8 + 4 * i)); if (own) { head.set(own.slice(0, 4), 32); head.set(own.slice(4), 36); }
  return { mass: Float32Array.from(m), term: Float32Array.from(t), light: Float32Array.from(light.length ? light : new Array(8).fill(0)), head, wide: k.wide_arcsec * ARCSEC };
}
/** Arcseconds by which light passing the lens's plane there is bent; the twin of cluster_bend. */
export function clusterBend(id: ClusterId, x: number, y: number): [number, number] {
  const { kept: k } = CLUSTERS[id], as = 1 / (k.far * ARCSEC); let a = 0, b = 0;
  for (const w of k.wide) { const [c, s] = w.axis as [number, number], u = (x / as - w.at[0]!), v = (y / as - w.at[1]!), [p, q] = termsBend(c * u + s * v, c * v - s * u, w.q, w.terms as [number, number][]); a += c * p - s * q; b += s * p + c * q; }
  return [a / ARCSEC, b / ARCSEC];
}
