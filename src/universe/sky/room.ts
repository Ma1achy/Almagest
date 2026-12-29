import * as det from '../../core/math/det';
import type { Look } from '../catalogue/light/found';
import type { Stored } from './batch';
import type { Vec3 } from '../interface';

type Field = Omit<Look, 'magnitude'>;

export function distance2(row: Stored, eye: Vec3) {
  const x = row.at[0] - eye[0], y = row.at[1] - eye[1], z = row.at[2] - eye[2];
  return x * x + y * y + z * z;
}

export function apparent(row: Stored, squaredMpc: number) {
  return row.rank + 2.5 * det.log10(Math.max(squaredMpc, 1e-12) / Math.max(row.far * row.far, 1e-12));
}

function inside(row: Stored, field: Field, keepNear: boolean) {
  const x = row.at[0] - field.eye[0], y = row.at[1] - field.eye[1], z = row.at[2] - field.eye[2];
  const distanceMpc = det.hypot(x, y, z);
  return field.half >= Math.PI || keepNear && distanceMpc < 1 ||
    x * field.axis[0] + y * field.axis[1] + z * field.axis[2] >= det.cos(field.half) * distanceMpc;
}

interface Candidate { row: Stored; visible: boolean; magnitude: number }

export function* makeRoom(rows: Iterable<Stored>, remove: (key: string, magnitude: number) => void, count: number, views: readonly Field[], retain: boolean) {
  if (!retain && views.some(v => v.half >= Math.PI)) return;
  const heap: Candidate[] = [];
  const worse = (a: Candidate, b: Candidate) => {
    if (a.visible !== b.visible) return !a.visible;
    if (a.magnitude !== b.magnitude) return a.magnitude > b.magnitude;
    if (!retain) return a.row.key < b.row.key;
    const x = a.row.name, y = b.row.name;
    const order = x[0] - y[0] || x[1] - y[1];
    return order ? order > 0 : a.row.key > b.row.key;
  };
  const sink = (i: number) => {
    const top = heap[i]!;
    while (i * 2 + 1 < heap.length) {
      let child = i * 2 + 1;
      if (child + 1 < heap.length && worse(heap[child + 1]!, heap[child]!)) child++;
      if (!worse(heap[child]!, top)) break;
      heap[i] = heap[child]!;
      i = child;
    }
    heap[i] = top;
  };
  for (const row of rows) {
    const visible = views.some(v => inside(row, v, !retain));
    if (retain || !visible) {
      const magnitude = retain ? Math.fround(apparent(row, distance2(row, views[0]!.eye))) : row.rank;
      heap.push({ row, visible, magnitude });
    }
    yield;
  }
  for (let i = (heap.length >> 1) - 1; i >= 0; i--) { sink(i); yield; }
  while (count-- > 0 && heap.length) {
    const lost = heap[0]!;
    remove(lost.row.key, lost.visible ? lost.magnitude : Infinity);
    const last = heap.pop()!;
    if (heap.length) { heap[0] = last; sink(0); }
    yield;
  }
}
