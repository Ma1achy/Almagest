import { PLANT, type Plant, type PlantId } from '../../../makers/life/flora/herbs/records';
import rows from './steps.json';
import { BoundedMap } from '../../../core/memory/cache';
import { STROKES } from './strokes';

export interface Form { readonly triangles: number; readonly errorMm: number; readonly offMm?: number }
// source: tools/build/tables/herb-strokes.ts, a mesh is told by how far it may be simplified in mm, its triangles, and how far it is off in mm
interface Row { readonly strokes: readonly number[]; readonly meshes: readonly (readonly number[])[] }
const table: Readonly<Record<string, Row>> = rows;

// source: ESTIMATE, no eye tells less than this, and what is left is rounding
const ALIKE_MM = 0.05;

// source: OURS, room is given step by step to what mends most for a triangle (engine/render/things/room): a form is worth its triangles where each step mends less for one than the step before it, which is the lower hull of error over triangles, and any other form is a detour
export function worthwhile(all: readonly Form[]): Form[] {
  const finest = Math.min(...all.map(one => one.errorMm)), last = all.filter(one => one.errorMm - finest < ALIKE_MM).reduce((a, b) => b.triangles < a.triangles ? b : a), out: Form[] = [];
  const mends = (a: Form, b: Form) => (a.errorMm - b.errorMm) / (b.triangles - a.triangles);
  for (const one of [...all].filter(x => x === last || x.triangles < last.triangles).sort((a, b) => a.triangles - b.triangles || a.errorMm - b.errorMm)) {
    if (out.length && (one.errorMm >= out.at(-1)!.errorMm || one.triangles === out.at(-1)!.triangles)) continue;
    while (out.length > 1 && mends(out.at(-1)!, one) >= mends(out.at(-2)!, out.at(-1)!)) out.pop();
    out.push(one);
  }
  return out;
}
// source: ESTIMATE, the stalks, blades and petals of small plants are some 2 mm wide where they are narrow
export const STALK_M = 0.002;
export const meshErrorM = (id: PlantId, triangles: number): number | undefined => { const mm = table[id]?.meshes.find(([, n]) => n === triangles)?.[2]; return mm === undefined ? undefined : mm / 1e3; };
// source: OURS, as many meshes as a plant may have; of more that are worth it the coarser stay, and the finest
export const MESHES = 4;
export const formsOf = ({ strokes, meshes }: Row): Form[] => [...strokes.map((errorMm, i) => ({ triangles: 2 * STROKES[i]!, errorMm })), ...meshes.map(([offMm, triangles, errorMm]) => ({ offMm: offMm!, triangles: triangles!, errorMm: errorMm! }))];

// source: OURS, a form that comes again tells a hair less, so that the order of the levels stays strict; and even the whole plant tells something, a micrometre
const AGAIN = 0.9999, LEAST_M = 1e-6;
interface Steps { readonly strokesMm: ReadonlyMap<number, number>; readonly meshes: readonly { readonly offM: number; readonly errorM: number; readonly triangles?: number }[] }
const known = new BoundedMap<PlantId, Steps>(Object.keys(PLANT).length);
// source: OURS, a plant that is not measured yet tells what the one most like it does, by its height, its reach and the area of its parts
const like = ({ high, reach, slots }: Plant) => [high, reach, slots.reduce((sum, { area }) => sum + area, 0)].map(x => Math.log(Math.max(x, 1e-4)));
export function kinOf(id: PlantId): PlantId {
  const own = like(PLANT[id]), off = (other: PlantId) => like(PLANT[other]).reduce((sum, x, i) => sum + (x - own[i]!) ** 2, 0);
  return (Object.keys(table) as PlantId[]).filter(other => other in PLANT).reduce((best, other) => off(other) < off(best) ? other : best);
}
export function stepsOf(id: PlantId): Steps {
  const had = known.get(id);
  if (had) return had;
  const row = table[id] ?? table[kinOf(id)]!;
  const stays = worthwhile(formsOf(row)), strokesMm = new Map<number, number>();
  let last = Infinity;
  for (const [n, mm] of STROKES.map((n, i) => [n, row.strokes[i]!] as const).sort(([a], [b]) => a - b)) { if (last === Infinity || stays.some(one => one.offMm === undefined && one.triangles === 2 * n)) last = mm; strokesMm.set(n, last); last *= AGAIN; }
  // source: OURS, the strokes of a plant come before its meshes, so a mesh that is no better than the last of them is left out
  const meshes = stays.filter(one => one.offMm !== undefined && one.errorMm < last);
  const steps: Steps = { strokesMm, meshes: Array.from({ length: MESHES }, (_, i) => { const one = i < MESHES - 1 && meshes[i] || meshes.at(-1)!; return { offM: one.offMm! / 1e3, errorM: Math.max(one.errorMm / 1e3, LEAST_M) * AGAIN ** i, triangles: one.triangles }; }) };
  known.set(id, steps);
  return steps;
}
