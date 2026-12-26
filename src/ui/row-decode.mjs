/** Rows of a buffer read by a type a shader declares; texels by a format. */
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { usage } from './verbs.mjs';

export const scalar = { f32:Float32Array, i32:Int32Array, u32:Uint32Array };
export function layoutOf(name, sources, table) {
  if (Object.hasOwn(scalar,name)) return { name, size:4 };
  if (table) return { name, size:16*table.rows, members:Object.entries(table.shape).map(([key,row])=>({
    name:key, offset:16*table.at[key], type:typeof row === 'number' ? {name:'array',count:row*4,stride:4,format:{name:'f32'}} :
      {members:row.map((field,i)=>{const [name,kind] = field.split(':'); return { name, offset:4*i, type:{name:kind ?? 'f32'} };})},
  })) };
  const layouts = new Map();
  for (const text of sources) {
    const s = new WgslReflect(text).structs.find(s=>s.name === name);
    if (!s) continue;
    layouts.set(JSON.stringify(s.members.map(m=>[m.name,m.offset,m.size,m.type.name])),s);
  }
  if (layouts.size !== 1) usage(layouts.size ? 'Struct has multiple layouts. Choose a scalar type' : 'Unknown struct. Use shader text or --as f32, u32 or i32');
  return [...layouts.values()][0];
}
export function decodeRows(buffer, layout) {
  let nonFinite = 0;
  function read(t,offset) {
    if (t.members) return Object.fromEntries(t.members.map(m=>[m.name,read(m.type,offset+m.offset)]));
    if (t.name === 'array') return Array.from({length:t.count},(_,i)=>read(t.format,offset+i*t.stride));
    if (t.name === 'atomic') return read(t.format,offset);
    const vector = /^vec([234])([fiuh])?$/.exec(t.name);
    const matrix = /^mat([234])x([234])([fh])?$/.exec(t.name);
    if (matrix) {
      const column = {name:'vec'+matrix[2]+(matrix[3] ?? ''),format:t.format};
      return Array.from({length:+matrix[1]},(_,i)=>read(column,offset+i*t.size/+matrix[1]));
    }
    if (vector) {
      const part = t.format ?? {name:vector[2]==='h' ? 'f16' : vector[2]+'32'};
      return Array.from({length:+vector[1]},(_,i)=>read(part,offset+(part.name==='f16'?2:4)*i));
    }
    if (t.name === 'f16') {
      const value = half(new DataView(buffer).getUint16(offset,true));
      if (Number.isFinite(value)) return value;
      nonFinite++;
      return String(value);
    }
    if (!Object.hasOwn(scalar,t.name)) usage('Unsupported member ' + t.name + '. Use --as u32 for raw words');
    const value = new scalar[t.name](buffer,offset,1)[0];
    if (Number.isFinite(value)) return value;
    nonFinite++;
    return String(value);
  }
  const rows = Array.from({length:buffer.byteLength/layout.size},(_,i)=>read(layout,i*layout.size));
  return { rows, nonFinite };
}
// source: IEEE 754 binary16, one sign bit, five exponent bits, ten fraction bits.
function half(word) {
  const exponent = word>>10&31, mantissa = word&1023;
  return (word&32768 ? -1 : 1)*(exponent === 31 ? mantissa ? NaN : Infinity : exponent ? (1+mantissa/1024)*2**(exponent-15) : mantissa*2**-24);
}
export function textureValues(bytes, format) {
  const parts = /^(r|rg|rgba|bgra)(8|16|32)(unorm|uint|sint|float)(-srgb)?$/.exec(format);
  if (!parts) usage('Choose an unpacked R, RG, RGBA or BGRA texture');
  const channels = parts[1].length, bits = +parts[2], kind = parts[3], data = new DataView(bytes);
  const values = new Float32Array(bytes.byteLength*8/bits);
  let nonFinite = 0;
  for (let i=0;i<values.length;i++) {
    const offset = i*bits/8;
    if (kind === 'float' && bits === 16) {
      values[i] = half(data.getUint16(offset,true));
    } else {
      const read = kind === 'float' ? 'Float' : kind === 'sint' ? 'Int' : 'Uint';
      values[i] = data['get'+read+bits](offset,true)/(kind === 'unorm' ? 2**bits-1 : 1);
    }
    if (!Number.isFinite(values[i])) nonFinite++;
  }
  return {values, channels, nonFinite};
}
