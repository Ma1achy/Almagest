import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWasm } from '../../../helpers/wasm';

interface AirGlowWasm {
  memory: WebAssembly.Memory;
  room(n: number): number;
  light_table(kind: number): number;
  air_room(n: number): number;
  air_open(nodes: number, angles: number, order: number): number;
  air_rays(index: number, heightM: number, pixelRad: number, disc: number, paths: number, seed: number): number;
}

function compactAir(): Float32Array {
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
  const data = Float32Array.from(out);
  new Uint32Array(data.buffer)[0] = 4;
  return data;
}

it('shows van Rhijn orbital limb brightening and dark-sky emission from oxygen airglow shells', () => {
  const core = loadWasm<AirGlowWasm>(new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url));
  const air = compactAir();
  air[9] = 4.8e-5;
  const install = (data: Float32Array, kind: number) => {
    const at = core.room(data.length);
    new Float32Array(core.memory.buffer, at, data.length).set(data);
    return core.light_table(kind);
  };
  expect(install(air, 0)).toBe(0);
  const drops = readFileSync(new URL('../../../../fixtures/weather/whole-drops.bin', import.meta.url));
  expect(install(new Float32Array(drops.buffer, drops.byteOffset, drops.byteLength / 4), 1)).toBe(0);

  const at = core.air_room(8);
  new Float32Array(core.memory.buffer, at, 8).set([0, 0, -1, air[8]!, 0, 0, 0, 0]);
  const index = core.air_open(6, 2, 2);
  expect(index).toBeGreaterThanOrEqual(0);

  const trace = (heightM: number, dir: [number, number, number]) => {
    const ptr = core.air_room(8);
    new Float32Array(core.memory.buffer, ptr, 8).set([dir[0], dir[1], dir[2], 0, 0, 0, 0, 0]);
    expect(core.air_rays(index, heightM, 0.001, 0, 0, 0)).toBe(0);
    return Array.from(new Float32Array(core.memory.buffer, ptr, 4));
  };
  const zenith = trace(0, [0, 0, 1]);
  const limb = trace(400_000, [0, 0.953, -0.303]);
  const limbRepeat = trace(400_000, [0, 0.953, -0.303]);
  expect(zenith[2]).toBeGreaterThan(0);
  expect(limb[2]).toBeGreaterThan(zenith[2]! * 10);
  expect(limbRepeat).toEqual(limb);
}, 30000);
