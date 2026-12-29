import { metaArchetype, RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, Word } from '../generated/abi';
import { VtPrimKind } from './layout';
import type { VtPrimSource } from './prims';

/** Floats of one complex as dust-volume-clusters.wgsl draws it: centre and chord norm, then three rows (row 0 with its catalogue index). */
export const CLUSTER_FLOATS = 16;

/** Compact complexes from emitIonisedGas. Their packet is the coeval
 * continuum and its H II light in one SED, evaluated in the active band
 * by tile-cull-count. The point catalogue has no role in this reduction.
 * Keep the producer's ellipsoid and projected half-light radius. */
export function clusterPrims(records: Float32Array, count: number): VtPrimSource[] {
  const words = new Uint32Array(records.buffer, records.byteOffset, records.length);
  const out: VtPrimSource[] = [];
  for (let i = 0; i < count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    if (metaArchetype(words[o + Word.meta]!) !== SplatArchetype.HII_NEBULA) continue;
    // The upper half of spec23 is microDetail. Compact gas has detail >= 2.
    const detail = words[o + Word.spec23]! >>> 16;
    if (detail < 0x4000 || detail >= 0x7c00) continue;
    const centre: [number, number, number] = [records[o]!, records[o + 1]!, records[o + 2]!];
    const q = o + Word.quat;
    const x = records[q]!, y = records[q+1]!, z = records[q+2]!, w = records[q+3]!;
    const a = 2 / Math.max(1e-20, x*x + y*y + z*z + w*w);
    const axes = [
      [1-a*(y*y+z*z), a*(x*y+w*z), a*(x*z-w*y)],
      [a*(x*y-w*z), 1-a*(x*x+z*z), a*(y*z+w*x)],
      [a*(x*z+w*y), a*(y*z-w*x), 1-a*(x*x+y*y)],
    ];
    const sigma = axes.map((_, k) => records[o + Word.scale + k]!);
    if (!sigma.every(s => s > 0 && Number.isFinite(s))) continue;
    // Bound the same q<=30 ellipsoid as the Gaussian chord test.
    const extent = centre.map((_, c) => Math.sqrt(30) * Math.hypot(...axes.map((v,k) => v[c]! * sigma[k]!)));
    const rows = axes.map((v,k) => v.map(t => t / sigma[k]!));
    const norm = 1 / (2 * Math.PI * sigma[0]! * sigma[1]! * sigma[2]!);
    out.push({ kind: VtPrimKind.CLUSTER, centre, rows, params: [norm, i, words[o + Word.seed_id]! >>> 24, 0],
      lo: [centre[0]-extent[0]!, centre[1]-extent[1]!, centre[2]-extent[2]!],
      hi: [centre[0]+extent[0]!, centre[1]+extent[1]!, centre[2]+extent[2]!] });
  }
  return out;
}
