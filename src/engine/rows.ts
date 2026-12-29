/**
 * Rows: what a kind says about one thing, as words in the one pool that every kind shares. A kind declares names and types once; the writer, the reader
 * here and the reader in the shader (`<kind>_read`) all follow from that one walk over the declaration, so no offset is ever written by hand.
 *
 * Three blocks, always in this order, by how long they hold: `fixed` (record and settings), `time` (written each frame), `band` (made again when the
 * bands change).
 */
import { f32ToF16Bits } from '../makers/galaxy/types';
import { f16BitsToF32 } from '../makers/galaxy/procedural-half';
import type { MaterialRow } from '../core/matter-types';

type Two = readonly [number, number];
type Three = readonly [number, number, number];
type Four = readonly [number, number, number, number];
/** What a field takes from a kind. A material is given whole; its row number in the table of matter is the engine's business. */
export interface FieldValue { f32: number; u32: number; vec2f: Two; vec3f: Three; vec4f: Four; quat: Four; material: MaterialRow; unorm4: Four; half2: Two }
export type FieldType = keyof FieldValue;
export type Fields = Readonly<Record<string, FieldType>>;
export interface RowSpec { fixed: Fields; time?: Fields; band?: Fields }
export type Block = 'fixed' | 'time' | 'band';
export const BLOCKS: readonly Block[] = ['fixed', 'time', 'band'];

type Of<F> = F extends Fields ? { -readonly [K in keyof F]: FieldValue[F[K]] } : unknown;
/** The values of one block, or of a whole row. */
export type BlockValues<S extends RowSpec, B extends Block> = Of<S[B]>;
export type RowValues<S extends RowSpec> = Of<S['fixed']> & Of<S['time']> & Of<S['band']>;

interface Way { words: number; wgsl: string; read: (at: (i: number) => string) => string }
// Word by word: the offline interpreter rounds a vector of whole numbers.
const float = (n: number): Way => ({ words: n, wgsl: `vec${n}f`, read: at => `vec${n}f(${Array.from({ length: n }, (_, i) => `bitcast<f32>(${at(i)})`).join(', ')})` });
const WAYS: Record<FieldType, Way> = {
  f32: { words: 1, wgsl: 'f32', read: at => `bitcast<f32>(${at(0)})` }, u32: { words: 1, wgsl: 'u32', read: at => at(0) }, material: { words: 1, wgsl: 'u32', read: at => at(0) },
  vec2f: float(2), vec3f: float(3), vec4f: float(4), quat: float(4),
  unorm4: { words: 1, wgsl: 'vec4f', read: at => `unpack4x8unorm(${at(0)})` }, half2: { words: 1, wgsl: 'vec2f', read: at => `unpack2x16float(${at(0)})` },
};

export interface RowField { name: string; type: FieldType; block: Block; at: number }
/** Turns a material into its row number. */
export type MaterialRowOf = (m: MaterialRow) => number;

export class RowLayout<S extends RowSpec = RowSpec> {
  readonly fields: readonly RowField[];
  /** Where each block begins and how many words it has. */
  readonly blocks: Readonly<Record<Block, { at: number; words: number }>>;
  readonly words: number;

  /** `lead`: words the engine keeps for itself before the first field. */
  constructor(readonly spec: S, lead = 0) {
    const fields: RowField[] = [], blocks = {} as Record<Block, { at: number; words: number }>;
    let at = lead;
    for (const block of BLOCKS) {
      const from = at;
      for (const [name, type] of Object.entries(spec[block] ?? {})) {
        if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`'${name}' is no name for a field: small letters, figures and _ only, for it is a name in the shader too`);
        if (fields.some(f => f.name === name)) throw new Error(`Two fields named '${name}'`);
        fields.push({ name, type, block, at }); at += WAYS[type].words;
      }
      blocks[block] = { at: from, words: at - from };
    }
    this.fields = fields; this.blocks = blocks; this.words = at;
  }

  /** Writes one block (or all) into `out`, whose first word is the row's first. A missing value is an error, not a 0. */
  write(values: Readonly<Record<string, unknown>>, out: Uint32Array, at: number, materialRow: MaterialRowOf, only?: Block): void {
    const f = new Float32Array(out.buffer, out.byteOffset, out.length);
    for (const field of this.fields) {
      if (only && field.block !== only) continue;
      const v = values[field.name], o = at + field.at;
      if (v === undefined) throw new Error(`No value for '${field.name}'`);
      switch (field.type) {
        case 'f32': f[o] = v as number; break;
        case 'u32': out[o] = v as number; break;
        case 'material': out[o] = materialRow(v as MaterialRow); break;
        case 'unorm4': out[o] = (v as Four).reduce((w, x, i) => (w | Math.round(Math.min(Math.max(x, 0), 1) * 255) << 8 * i) >>> 0, 0); break;
        case 'half2': out[o] = (f32ToF16Bits((v as Two)[1]) << 16 | f32ToF16Bits((v as Two)[0])) >>> 0; break;
        default: (v as readonly number[]).forEach((x, i) => { f[o + i] = x; });
      }
    }
  }

  /** A row as the shader sees it; a material as its row number. */
  read(words: Uint32Array, at: number): Record<string, number | number[]> {
    const f = new Float32Array(words.buffer, words.byteOffset, words.length), out: Record<string, number | number[]> = {};
    for (const { name, type, at: rel } of this.fields) {
      const o = at + rel, w = words[o]!;
      out[name] = type === 'f32' ? f[o]! : type === 'u32' || type === 'material' ? w : type === 'unorm4' ? [0, 8, 16, 24].map(s => (w >>> s & 255) / 255)
        : type === 'half2' ? [f16BitsToF32(w & 0xffff), f16BitsToF32(w >>> 16)] : [...f.subarray(o, o + WAYS[type].words)];
    }
    return out;
  }

  /** A struct and `fn <name>_read(o)`, `o` being the row's first word in `pool: array<u32>`. */
  wgsl(name: string, struct = `${name}_Row`): string {
    if (!this.fields.length) throw new Error(`The row of ${name} has no field`);
    return `struct ${struct} { ${this.fields.map(f => `${f.name}: ${WAYS[f.type].wgsl}`).join(', ')} }
fn ${name}_read(o: u32) -> ${struct} {
  return ${struct}(${this.fields.map(f => WAYS[f.type].read(i => `pool[o + ${f.at + i}u]`)).join(',\n    ')});
}`;
  }
}
