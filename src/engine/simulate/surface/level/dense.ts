import type { Made } from '../../../../makers/shared/records/things';
import { cross, len, mul, sub, type Vector3 } from '../../solid/geometry/vec';
import { addPlane, compact, quadricCost, reduce } from '../reduce';

interface Cell { quadric: Float64Array; vertex: number; cost: number; weight: number; sums: Float64Array }

// source: Lindstrom (2000), Out-of-Core Simplification of Large Polygonal Models. Choose an original vertex to keep its attributes.
export function reduceDense(mesh: Made, stride: number, cellM: number, target: number, toneWord: number) {
  const rows = { stride, keep: [], creaseCos: -1 };
  const faces: number[] = [];
  const { words, index } = mesh;
  if (index.length <= target * 3) return { mesh: reduce(mesh, rows, target, undefined, faces), faces };
  const data = new Float32Array(words.buffer, words.byteOffset, words.length);
  const point = (v: number): Vector3 => [data[v * stride]!, data[v * stride + 1]!, data[v * stride + 2]!];
  const grid = new Map<string, Cell>();
  const cells = Array.from({ length: words.length / stride }, (_, v) => {
    const key = point(v).map(x => Math.floor(x / cellM)).join();
    let cell = grid.get(key);
    if (!cell) grid.set(key, cell = { quadric: new Float64Array(10), vertex: v, cost: Infinity, weight: 0, sums: new Float64Array(3) });
    return cell;
  });
  for (let i = 0; i < index.length; i += 3) {
    const a = point(index[i]!), b = point(index[i + 1]!), c = point(index[i + 2]!);
    const normal = cross(sub(b, a), sub(c, a)), twiceArea = len(normal);
    if (!twiceArea) continue;
    const weighted = mul(normal, 1 / Math.sqrt(twiceArea));
    for (let k = i; k < i + 3; k++) {
      const v = index[k]!, cell = cells[v]!, tone = words[v * stride + toneWord]!;
      addPlane(cell.quadric, weighted, a);
      cell.weight += twiceArea;
      for (let j = 0; j < 3; j++) cell.sums[j]! += twiceArea * (tone >>> (8 * j) & 255);
    }
  }
  cells.forEach((cell, v) => {
    const cost = quadricCost(cell.quadric, point(v));
    if (cost < cell.cost) { cell.cost = cost; cell.vertex = v; }
  });
  const surviving = new Map<string, { vertices: number[]; face: number }>();
  for (let i = 0; i < index.length; i += 3) {
    const a = cells[index[i]!]!.vertex, b = cells[index[i + 1]!]!.vertex, c = cells[index[i + 2]!]!.vertex;
    if (a === b || b === c || c === a) continue;
    const key = [a, b, c].sort((x, y) => x - y).join();
    const prior = surviving.get(key)?.vertices;
    if (!prior) surviving.set(key, { vertices: [a, b, c], face: i / 3 });
    else if (prior[(prior.indexOf(a) + 1) % 3] === c) surviving.delete(key);
  }
  const kept: number[] = [], source: number[] = [];
  for (const { vertices, face } of surviving.values()) {
    kept.push(...vertices);
    source.push(face);
  }
  const original: number[] = [], selected: number[] = [];
  const coarse = compact(mesh, rows, kept, original);
  function merge(from: number, to: number) {
    const a = cells[original[from]!]!, b = cells[original[to]!]!;
    b.weight += a.weight;
    for (let j = 0; j < 3; j++) b.sums[j]! += a.sums[j]!;
  }
  const result = reduce(coarse, { ...rows, merge }, target, selected, faces);
  for (let i = 0; i < result.words.length / stride; i++) {
    const cell = cells[original[selected[i] ?? i]!]!, at = i * stride + toneWord;
    if (!cell.weight) continue;
    let tone = result.words[at]! & 0xff000000;
    for (let j = 0; j < 3; j++) tone |= Math.round(cell.sums[j]! / cell.weight) << (8 * j);
    result.words[at] = tone;
  }
  return { mesh: result, faces: faces.map(i => source[i]!) };
}
