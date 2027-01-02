import { madeRecord } from '../../../../core/loading/maker-request';
import { broken } from '../../../../core/result';
import type { Vector3 } from '../../../../core/math/vec';
import type { Core } from '../core';
import type { Range } from './bands';
import { put, words } from './maker';
import type { PagePlan } from './plan';

export interface Traces { readonly indices: Float32Array; readonly values: Float32Array }

export function footprint(core: Core, centre: Vector3, drift: Vector3, { halfKm, size }: PagePlan, { first, end }: Range) {
  madeRecord(core.page_cells(...centre, halfKm, size, ...drift, first, end), 'the weather of cloud rows');
  return words(core);
}

// source: 73,332 traces in 3.82 s on the Mars-sized test globe. Yield in less than the time of a 16-row band.
const BATCH = 512;

export function* trace(core: Core, indices: Float32Array): Generator<void, Traces> {
  let values: Float32Array | undefined;
  for (let start = 0; start < indices.length; start += BATCH) {
    put(core, indices.subarray(start, start + BATCH));
    const width = madeRecord(core.trace_cells(), 'the requested weather cells');
    values ??= new Float32Array(indices.length * width);
    values.set(new Float32Array(core.memory.buffer, core.at(), core.size()), start * width);
    yield;
  }
  return { indices, values: values ?? new Float32Array() };
}

export function useTraces(core: Core, traces: readonly Traces[]) {
  const indices = traces.map(t => t.indices);
  put(core, ...indices, ...traces.map(t => t.values));
  madeRecord(core.use_cells(indices.reduce((sum, part) => sum + part.length, 0)), 'the traces for a cloud band');
}

export function untraced(footprints: readonly Float32Array[], previous: readonly Traces[], wide: number) {
  const present = new Uint8Array(wide * wide / 2);
  for (const { indices } of previous) for (const i of indices) present[i] = 1;
  for (const cells of footprints) for (const i of cells) if (!present[i]) present[i] = 2;
  const needed = new Float32Array(present.length);
  let count = 0;
  for (let i = 0; i < present.length; i++) if (present[i] === 2) needed[count++] = i;
  return needed.subarray(0, count);
}

export function forRows(indices: Float32Array, traces: readonly Traces[], wide: number): Traces {
  const slots = new Uint32Array(wide * wide / 2);
  for (let i = 0; i < indices.length; i++) slots[indices[i]!] = i + 1;
  let found = 0;
  const first = traces[0]!, width = first.values.length / first.indices.length;
  const values = new Float32Array(indices.length * width);
  for (const part of traces) for (let i = 0; i < part.indices.length; i++) {
    const slot = slots[part.indices[i]!]!;
    if (!slot) continue;
    found++;
    values.set(part.values.subarray(i * width, (i + 1) * width), (slot - 1) * width);
  }
  if (found !== indices.length) broken('Trace every cell of a cloud band once');
  return { indices, values };
}
