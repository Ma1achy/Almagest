import { noteFault } from '../../../core/workers/spawn';
import { attempt, broken } from '../../../core/result';
import type { Made } from '../../../makers/shared/records/things';
import { jobKey, type JobSource } from '../jobs/queue';
import type { SurfaceError } from '../../../makers/shared/records/things';

export function meshKey(source: JobSource, job: string, data: unknown): string {
  const version = source.jobs?.[job]?.keep;
  if (!version) broken('Version the mesh job before preparing it for release');
  return version + '|' + jobKey(source, job, data);
}
export function meshId(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) >>> 0;
  return h;
}
export function meshFile(key: string) {
  return 'mesh-' + meshId(key).toString(16) + '.lod';
}

const fields = ['omittedM', 'forwardM', 'reverseM', 'lengthM', 'rmsM', 'light', 'coverage', 'appearanceM', 'projectedM'] as const;
export function packLevel(key: string, made: Made) {
  if (!made.error) broken('Measure this mesh before packing it');
  const name = new TextEncoder().encode(JSON.stringify([key, made.regions, ...made.parts ? [made.parts] : []]));
  const start = 16 + fields.length * 8 + Math.ceil(name.length / 4) * 4;
  const buffer = new ArrayBuffer(start + made.index.byteLength + made.words.byteLength);
  const view = new DataView(buffer);
  [name.length, made.index.length, made.words.length, made.corners ?? 0].forEach((x, i) => view.setUint32(4 * i, x, true));
  fields.forEach((field, i) => view.setFloat64(16 + i * 8, made.error![field], true));
  new Uint8Array(buffer, 16 + fields.length * 8).set(name);
  let at = start;
  for (const values of [made.index, made.words]) for (const word of values) {
    view.setUint32(at, word, true);
    at += 4;
  }
  return buffer;
}

export function unpackLevel(key: string, buffer: ArrayBuffer): Made | undefined {
  const view = new DataView(buffer), head = 16 + 8 * fields.length;
  if (buffer.byteLength < head) return;
  const n = view.getUint32(0, true), indices = view.getUint32(4, true), words = view.getUint32(8, true), corners = view.getUint32(12, true);
  let at = head + Math.ceil(n / 4) * 4;
  if (at + (indices + words) * 4 !== buffer.byteLength) return;
  const record = attempt(() => JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, head, n))) as unknown,
    cause => ({ kind: 'mesh', cause } as const));
  if (!record.ok || !Array.isArray(record.value)) {
    noteFault('The saved mesh is damaged. Making it again.', key + (record.ok ? '' : ' ' + String(record.error.cause)));
    return;
  }
  const [stored, regions, parts] = record.value as [string, Made['regions'], Made['parts']];
  if (stored !== key) return;
  const error = {} as SurfaceError;
  fields.forEach((field, i) => error[field] = view.getFloat64(16 + i * 8, true));
  const take = (count: number) => {
    const values = new Uint32Array(count);
    for (let i = 0; i < count; i++, at += 4) values[i] = view.getUint32(at, true);
    return values;
  };
  return { index: take(indices), words: take(words), error, ...regions && { regions }, ...parts && { parts }, ...corners && { corners } };
}

export function prebuilt(files: Record<string, string>, read: (url: string) => ArrayBuffer | undefined) {
  const paths = new Map(Object.entries(files).map(([path, url]) => [path.split('/').pop(), url]));
  return (source: JobSource, job: string, data: unknown) => {
    if (!paths.size || !source.jobs?.[job]?.keep) return;
    const key = meshKey(source, job, data), url = paths.get(meshFile(key));
    if (!url) return;
    const bytes = read(url);
    return bytes && unpackLevel(key, bytes);
  };
}
