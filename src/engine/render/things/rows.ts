import { packHalf2, unpackHalf2 } from '../../../core/memory/f16';
import type { MaterialRow } from '../../../core/physics/matter/types';
import { broken, unhandled } from '../../../core/result';
import type { Block, FieldType, Four, RowSpec, Two } from '../../run/things/row-spec';

const BLOCKS: readonly Block[] = ['fixed', 'time', 'band'];
interface Way { words: number; wgsl: string; read(at: (i: number) => string): string }
const float = (n: number): Way => ({ words: n, wgsl: `vec${n}f`,
  read: at => `vec${n}f(${Array.from({ length: n }, (_, i) => `bitcast<f32>(${at(i)})`).join(', ')})` });
const WAYS: Record<FieldType, Way> = {
  f32: { words: 1, wgsl: 'f32', read: at => `bitcast<f32>(${at(0)})` },
  u32: { words: 1, wgsl: 'u32', read: at => at(0) },
  material: { words: 1, wgsl: 'u32', read: at => `material_row(${at(0)})` },
  vec2f: float(2), vec3f: float(3), vec4f: float(4), quat: float(4),
  unorm4: { words: 1, wgsl: 'vec4f', read: at => `unpack4x8unorm(${at(0)})` },
  half2: { words: 1, wgsl: 'vec2f', read: at => `unpack2x16float(${at(0)})` },
};

export interface RowField { name: string; type: FieldType; block: Block; at: number }
export type MaterialRowOf = (material: MaterialRow) => number;

export class RowLayout {
  readonly fields: readonly RowField[];
  readonly words: number;

  constructor(spec: RowSpec, lead = 0) {
    const fields: RowField[] = [];
    let at = lead;
    for (const block of BLOCKS) for (const [name, type] of Object.entries(spec[block] ?? {})) {
      if (!/^[a-z][a-z0-9_]*$/.test(name)) broken(`Use small letters, figures and _ in the field name '${name}'`);
      if (fields.some(field => field.name === name)) broken(`Use '${name}' for one field of a row`);
      fields.push({ name, type, block, at });
      at += WAYS[type].words;
    }
    this.fields = fields;
    this.words = at;
  }

  write(values: Readonly<Record<string, unknown>>, out: Uint32Array, at: number, materialRow: MaterialRowOf): void {
    const floats = new Float32Array(out.buffer, out.byteOffset, out.length);
    for (const field of this.fields) {
      const value = values[field.name], o = at + field.at;
      if (value === undefined) broken(`Supply a value for '${field.name}'`);
      switch (field.type) {
        case 'f32': floats[o] = value as number; break;
        case 'u32': out[o] = value as number; break;
        case 'material': out[o] = materialRow(value as MaterialRow); break;
        case 'unorm4': out[o] = (value as Four).reduce((word, x, i) => (word | Math.round(Math.min(Math.max(x, 0), 1) * 255) << 8 * i) >>> 0, 0); break;
        case 'half2': out[o] = packHalf2(...value as Two); break;
        case 'vec2f': case 'vec3f': case 'vec4f': case 'quat': floats.set(value as readonly number[], o); break;
        default: unhandled(field.type);
      }
    }
  }

  read(words: Uint32Array, at: number): Record<string, number | number[]> {
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length), out: Record<string, number | number[]> = {};
    for (const { name, type, at: from } of this.fields) {
      const o = at + from, word = words[o]!;
      switch (type) {
        case 'f32': out[name] = floats[o]!; break;
        case 'u32': case 'material': out[name] = word; break;
        case 'unorm4': out[name] = [0, 8, 16, 24].map(shift => (word >>> shift & 255) / 255); break;
        case 'half2': out[name] = unpackHalf2(word); break;
        case 'vec2f': case 'vec3f': case 'vec4f': case 'quat': out[name] = [...floats.subarray(o, o + WAYS[type].words)]; break;
        default: unhandled(type);
      }
    }
    return out;
  }

  wgsl(name: string): string {
    if (!this.fields.length) broken(`Give the row of ${name} a field`);
    const struct = `${name}_Row`;
    return `struct ${struct} { ${this.fields.map(f => `${f.name}: ${WAYS[f.type].wgsl}`).join(', ')} }
fn ${name}_read(o: u32) -> ${struct} {
  return ${struct}(${this.fields.map(f => WAYS[f.type].read(i => `pool[o + ${f.at + i}u]`)).join(',\n    ')});
}`;
  }
}
