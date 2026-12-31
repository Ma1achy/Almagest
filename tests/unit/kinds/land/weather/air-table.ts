import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { loadWasm } from '../../../helpers/wasm';

export interface Maker {
  memory: WebAssembly.Memory;
  room(n: number): number;
  light_table(kind: number): number;
  air_room(n: number): number;
  air_ice(radiusRad: number, samples: number): number;
  air_begin(nodes: number, angles: number, order: number, rows: number): number;
  air_keep(index: number): number;
  air_step(): number;
  air_close(): number;
  air_pack(index: number): number;
  air_ptr(): number;
  air_open(nodes: number, angles: number, order: number): number;
  air_cells(index: number, width: number, height: number, cellM: number, layerM: number, sea: number): number;
  air_rays(index: number, heightM: number, pixelRad: number, disc: number, paths: number, seed: number): number;
  air_surface(index: number, heightM: number): number;
}

export const maker = () => loadWasm<Maker>(new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url));
export function install(core: Maker, data: Float32Array, kind = 0): number {
  const at = core.room(data.length);
  new Float32Array(core.memory.buffer, at, data.length).set(data);
  return core.light_table(kind);
}

export function compactAir(): Float32Array {
  const bytes = readFileSync(new URL('../../../../fixtures/weather/whole-earth-air.bin', import.meta.url));
  const raw = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const [bands, heights, angles, scatter, absorb, levels] = new Uint32Array(bytes.buffer, bytes.byteOffset, 6);
  const out = [...raw.slice(0, 10)];
  let offset = out.length;
  function copy(n: number, count = n, scale = 1) {
    out.push(...raw.slice(offset, offset + count).map(v => v * scale));
    offset += n;
  }
  const vector = () => copy(bands!, 4);
  for (let i = 0; i < 4; i++) vector();
  copy(heights! + levels!);
  copy(3 * bands!, 12, bands! / 4);
  for (let i = 0; i < absorb!; i++) { copy(heights!); vector(); }
  for (let i = 0; i < scatter!; i++) {
    copy(heights!);
    for (let j = 0; j < angles! + 2; j++) vector();
  }
  expect(offset).toBe(raw.length);
  const data = Float32Array.from(out);
  new Uint32Array(data.buffer)[0] = 4;
  return data;
}
