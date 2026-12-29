import type { Size } from '../cast/sizes';
import type { Aloft } from './aloft';
/** Room of the bodies of the air by kind and seed, m, as they hang at rest and a tenth more; triangles; mean colour. Made by tools/fauna/aloft.ts. */
export const ALOFT: Readonly<Record<string, Size>> = {};
/** Where guests sit on a host, by picture and host: the host's length, then six numbers each, place and way out, in 16 bits, as text. */
export const SEATS: Readonly<Record<string, { long: number; at: string }>> = {};
export const sizeOfAloft = (a: Aloft): Size => { const s = ALOFT[`${a.kind} ${a.seed ?? 0}`] ?? ALOFT[`${a.kind} 0`]; if (!s) throw new Error(`The size of '${a.kind}' is not known: tools/fauna/aloft.ts`); return s; };
