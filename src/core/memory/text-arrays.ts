import { broken } from '../result';

const KINDS = { Float64Array, Float32Array, Uint32Array, Int32Array, Uint8Array } as const;
type Kind = keyof typeof KINDS;
interface Written { readonly array: Kind; readonly base64: string }

const isWritten = (x: object): x is Written => 'array' in x && typeof x.array === 'string' && x.array in KINDS && 'base64' in x && typeof x.base64 === 'string';

// source: ECMA-262 JSON.stringify, which writes a typed array as an object of its places, without a length, and an infinite number as null
export const textWithArrays = (value: unknown): string => JSON.stringify(value, (_, part: unknown) => {
  if (!ArrayBuffer.isView(part)) return part;
  const array = part.constructor.name;
  if (!(array in KINDS)) broken('A file of text holds no ' + array);
  const bytes = new Uint8Array(part.buffer, part.byteOffset, part.byteLength);
  return { array: array as Kind, base64: btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')) } satisfies Written;
});

export function arraysIn(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(arraysIn);
  if (!value || typeof value !== 'object') return value;
  if (isWritten(value)) return new KINDS[value.array](Uint8Array.from(atob(value.base64), c => c.charCodeAt(0)).buffer);
  return Object.fromEntries(Object.entries(value).map(([name, part]) => [name, arraysIn(part)]));
}
