/** A small plant as its outline: the free edges of its maker's own mesh, with as few parts as it draws it from afar. */
import type { Skeleton } from '../../makers/skeleton';
import { FAR, made } from '../../makers/flora/herbs/slots';
import type { PlantId } from './plants';

export interface HerbForm { plant: PlantId; form: number }
export function skeletonOf({ plant, form }: HerbForm): Skeleton {
  const { mesh } = made(plant, form, FAR[0]), edges = new Map<string, { a: readonly number[]; b: readonly number[]; faces: number }>();
  // Corners are not shared between parts, nor always within one: two are the same where they lie together.
  const name = (p: readonly number[]) => p.map(x => Math.round(x * 1e5)).join();
  for (let i = 0; i < mesh.nt; i++) for (let k = 0; k < 3; k++) {
    const a = mesh.at(mesh.f.a[3 * i + k]!), b = mesh.at(mesh.f.a[3 * i + (k + 1) % 3]!), key = [name(a), name(b)].sort().join('|'), had = edges.get(key);
    if (had) had.faces++; else edges.set(key, { a: [...a], b: [...b], faces: 1 });
  }
  const longM = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((x, k) => x - b[k]!));
  const free = [...edges.values()].filter(e => e.faces === 1);
  return { levels: [0.2, 0.05, 0].map(errorM => {
    const shown = free.filter(({ a, b }) => longM(a, b) > errorM);
    return { errorM, ends: Float32Array.from(shown.flatMap(({ a, b }) => [...a, ...b])), radiiM: new Float32Array(shown.length) };
  }), leaves: new Float32Array(), crownM: null };
}
