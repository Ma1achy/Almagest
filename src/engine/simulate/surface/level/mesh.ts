import { BoundedMap } from '../../../../core/memory/cache';
import { broken } from '../../../../core/result';
import { clusterLevel } from './cluster';
import type { Kind, Level, LevelMesh } from '../../../run/things/kind';
import type { Made } from '../../../../makers/shared/records/things';
import { madeBytes, recordText, type Job } from '../../../run/jobs/queue';
import { facesOf } from '../../solid/geometry/bodies';
import { identical, measure } from '../measure';
import type { SurfaceError } from '../../../../makers/shared/records/things';
import { reduce, triangleTarget, type MeshRows } from '../reduce';

export const MESH_VERSION = 'surface-2';

interface MeshRecipe<Q> {
  names: readonly (string | null)[];
  estimateMs: number;
  triangles?: (record: Q, level: number) => number | undefined;
  make: (record: Q, level: number) => Made;
  rows?: MeshRows | ((made: Made) => MeshRows);
  radiusPx?: (level: number) => number | undefined;
  compare?: (near: Made, other: Made, record: Q, reference: (slot: number) => Made, level: number) => SurfaceError;
  referenceSlot?: number;
  against?: (record: Q, level: number) => { readonly near: Made; readonly base?: Made };
  together?: { base: number; compare: (near: Made, other: Made, nearBase: Made, otherBase: Made, record: Q) => SurfaceError };
  omission?: { base: number; measureM: (base: Made, extra: Made) => number };
  clustered?: true;
}
interface Recipe<R, Q> {
  version: string;
  of(record: R): Q;
  scale?(record: R): number;
  featureM(record: R, level: number): number;
  bytes?(record: R, level: number): number;
  start: readonly { corners: number[]; stands?: true; needs?: string }[];
  early?: Readonly<Record<string, { readonly estimateMs: number; run(record: Q): Made; readonly alone?: true }>>;
  whole?: number;
  // source: OURS, a part that no step makes a mesh of still has its place among the parts
  meshes: readonly (MeshRecipe<Q> | { readonly names: readonly null[] })[];
}
// source: ESTIMATE, the nearest leaves of a large tree take two seconds of a free core, and fifty times that beside a picture drawn by the processor
const HUNG_MS = 300_000;
const copyMesh = (m: Made): Made => ({ ...m, index: m.index.slice(), words: m.words.slice() });
// source: at most a quarter of the surface pool (pool.ts) per worker.
const MAX_BYTES = 32 * 2 ** 20;
const kept = new BoundedMap<string, { owner: object; mesh: Made }>(Infinity, {
  maxBytes: MAX_BYTES,
  sizeOf: entry => madeBytes(entry.mesh),
});
const keptBuffers = new WeakSet<ArrayBufferLike>();
const ownMesh = (m: Made): Made => keptBuffers.has(m.words.buffer) || keptBuffers.has(m.index.buffer) ? copyMesh(m) : m;
export function sharedMesh(owner: object, key: string, make: () => Made): Made {
  const old = kept.get(key);
  if (old?.owner === owner) return old.mesh;
  const mesh = make();
  keptBuffers.add(mesh.words.buffer).add(mesh.index.buffer);
  kept.set(key, { owner, mesh });
  return mesh;
}

function meshId(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) >>> 0;
  return h;
}
function hand(key: string): string {
  return 'levels-' + meshId(key) % 64;
}

export function meshLevels<R extends object, Q extends object>(recipe: Recipe<R, Q>):
  Pick<Kind<Kind['row'], R>, 'jobs' | 'levels' | 'detailScale'> {
  const { start, of, scale, featureM } = recipe, meshes = recipe.meshes.map((mesh): MeshRecipe<Q> => 'make' in mesh ? mesh : { ...mesh, estimateMs: 0, make: () => broken('Ask no mesh of a part that has none') });
  const count = start.length + meshes[0]!.names.length;
  const lastOf = meshes.map(({ names }) => names.reduce((last, name, i) => name ? i : last, -1));
  const version = MESH_VERSION + '|' + recipe.version;
  const shared = (key: string, make: () => Made) => sharedMesh(recipe, key, make);
  const jobs: Record<string, Job<Q, Made> & { of(record: R): Q }> = {};
  for (const [name, { estimateMs, run, alone }] of Object.entries(recipe.early ?? {})) jobs[name] = { of, estimateMs, run, keep: version, ...alone && { alone: (record: Q) => hand(version + recordText(record)) } };
  const candidate = (slot: number, record: Q, level: number) => {
    const mesh = meshes[slot]!, step = level - start.length;
    const make = () => {
      const made = mesh.make(record, level), radiusPx = mesh.radiusPx?.(level);
      const layout = typeof mesh.rows === 'function' ? mesh.rows(made) : mesh.rows;
      return radiusPx !== undefined && layout ? reduce(made, layout, triangleTarget(radiusPx, made.index.length / 3)) : made;
    };
    if (!meshes.some(m => m.together?.base === slot && m.names[step])) return ownMesh(make());
    const m = shared(version + '|' + slot + '/' + step + '|' + recordText(record), make);
    return copyMesh(m);
  };
  meshes.forEach((mesh, slot) => {
    if (mesh.names.length + start.length !== count) broken('Give each mesh the same number of steps, with null for unused steps');
    const source = meshes[mesh.referenceSlot ?? slot]!;
    const last = lastOf[mesh.referenceSlot ?? slot]!;
    if (last < 0) return;
    mesh.names.forEach((name, i) => {
      if (!name || mesh.names.lastIndexOf(name) !== i) return;
      if (jobs[name]) broken('Use a distinct job name for each mesh');
      const level = start.length + i;
      jobs[name] = {
        of, estimateMs: mesh.estimateMs, hungMs: HUNG_MS, keep: version,
        alone: record => hand(version + recordText(record)),
        run(record) {
          const reference = (index: number) => shared(version + '|' + index + '|' + recordText(record), () => {
            const part = meshes[index]!;
            const step = lastOf[index]!;
            if (step < 0) broken('Use a mesh with a near form as the reference');
            return part.make(record, start.length + step);
          });
          const held = i === last && source === mesh ? undefined : mesh.against?.(record, level);
          const near = held?.near ?? reference(mesh.referenceSlot ?? slot);
          if (mesh.clustered) {
            const rows = typeof mesh.rows === 'function' ? mesh.rows(near) : mesh.rows;
            if (!rows) broken('Give a row layout for mesh clusters');
            return clusterLevel(near, rows, mesh.radiusPx!(level) ?? Infinity);
          }
          if (i === last && source === mesh) {
            let error = identical;
            if (mesh.omission) {
              const { base, measureM } = mesh.omission;
              const main = reference(base);
              error = { ...identical, omittedM: measureM(main, near) };
            }
            return { ...copyMesh(near), error };
          }
          const made = candidate(slot, record, level);
          const other = made.words.buffer === near.words.buffer || made.index.buffer === near.index.buffer ? copyMesh(made) : made;
          const rows = (m: Made) => typeof mesh.rows === 'function' ? mesh.rows(m) : mesh.rows;
          const otherRows = rows(other), nearRows = rows(near);
          if (mesh.together) {
            const { base, compare } = mesh.together;
            const full = held?.base ?? reference(base);
            const part = candidate(base, record, level);
            return { ...other, error: compare(near, other, full, part, record) };
          }
          if (mesh.compare) return { ...other, error: mesh.compare(near, other, record, reference, level) };
          if (!nearRows || !otherRows) broken('Give the vertex layout or a comparison for packed forms');
          const error = measure(facesOf(near, nearRows.stride, nearRows.head), facesOf(other, otherRows.stride, otherRows.head));
          return { ...other, error };
        },
      };
    });
  });
  const levels: Level<R>[] = Array.from({ length: count }, (_, level) => {
    const parts = meshes.map(({ names, omission, together, triangles }, i): LevelMesh => {
      const name = names[level - start.length];
      if (name) return { needs: { job: name }, ...triangles && { triangles: (r: object) => triangles(of(r as R), level) }, ...together && { measuresWhole: true as const } };
      const needs = start[level]?.corners[i] ? start[level]!.needs : undefined;
      return { corners: start[level]?.corners[i] ?? 0, ...needs && { needs: { job: needs } }, ...omission && level >= start.length && { omitted: names.at(-1)! } };
    });
    return {
      ...parts[0], more: parts.slice(1), ...(level < (recipe.whole ?? 0) && { whole: true as const }), ...(start[level]?.stands && { stands: true as const }),
      error: r => ({ lengthM: featureM(r, level), light: 0 }), bytes: r => recipe.bytes?.(r, level) ?? 0,
    };
  });
  return { jobs, levels, detailScale: scale ?? (() => 1) };
}

export function automaticLevels<R extends object>(options: {
  version: string; corners: number; estimateMs: number; make(record: R): Made;
  rows: MeshRows; reachM(record: R): number; radiiPx?: readonly number[];
}) {
  const radii = [...options.radiiPx ?? [8, 16, 32, 64, 128, 256], Infinity];
  if (radii.some((x, i) => !(x > (radii[i - 1] ?? 0)))) broken('Supply increasing positive radii in pixels');
  return meshLevels<R, R>({
    version: options.version + '-clusters-' + radii.join(','), of: r => r, start: [{ corners: [options.corners] }],
    featureM: (r, l) => options.reachM(r) / (l ? radii[l - 1]! : 1),
    meshes: [{ names: radii.map((_, i) => 'surface' + (i + 1)), make: options.make, rows: options.rows,
      estimateMs: options.estimateMs, clustered: true, radiusPx: l => radii[l - 1] }],
  });
}
