import { readHead } from '../../../core/memory/headed';
import { BoundedMap } from '../../../core/memory/cache';
import { fetchBytes, heldFile, unreadable, type FileFault } from '../../../core/loading/held-file';
import { attempt, broken, type Result } from '../../../core/result';
import { LAM } from './visible-bands';
import { PHASES, PLACES, type Columns } from './columns';

interface Part { rank: number; depths: number; dyes: number; at: number; left: number[]; right: number[] }
export function readColumns(file: ArrayBuffer): Columns {
  const headed = readHead(file);
  if (!headed.ok) broken('The weather columns of a giant begin with their table');
  const { head, dataAt } = headed.value, data = new Int16Array(file, dataAt);
  return Object.fromEntries(Object.entries(head as Record<string, Part>).map(([k, p]) => {
    const rows = LAM.length * p.depths * p.dyes, r = p.rank, A = PHASES.length, left = new Float32Array(A * rows * r), right = new Float32Array(A * r * PLACES); let at = p.at;
    for (let a = 0; a < A; a++) {
      for (let i = 0; i < rows * r; i++) left[a * rows * r + i] = data[at++]! / 32767 * p.left[a * r + i % r]!;
      for (let i = 0; i < r * PLACES; i++) right[a * r * PLACES + i] = data[at++]! / 32767 * p.right[a * r + Math.floor(i / PLACES)]!;
    }
    return [k, { rank: r, depths: p.depths, dyes: p.dyes, left, right }];
  }));
}
const name = 'weather columns';
// source: giants/maps/columns.bin, one shared table serves the column records of every giant
const books = new BoundedMap<string, Promise<Result<Columns, FileFault>>>(2);

export function columnsFrom(url: URL): Promise<Result<Columns, FileFault>> {
  return books.getOrMake(url.href, () => openColumns(url).then(answer => {
    if (!answer.ok) books.delete(url.href);
    return answer;
  }));
}

async function openColumns(url: URL): Promise<Result<Columns, FileFault>> {
  const read = url.protocol === 'file:' ? heldFile(name, () => url).bytes() : await fetchBytes(name, url);
  return read.ok ? attempt(() => readColumns(read.value), unreadable(name)) : read;
}
