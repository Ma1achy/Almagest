import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { able } from '../../../tests/unit/helpers/native/index.ts';
import { AT, composeWords, entryAlone, readsCounted } from './layers.mjs';
import { replay } from './replay.mjs';

const folder = mkdtempSync(join(tmpdir(), 'capture-')), W = 32, H = 16, TILE = 16;
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const head = `struct Cfg { width: u32, height: u32, tilePx: u32, firstTile: u32, tileBatch: u32, lampCount: u32, hasSurfaceHits: u32, flags: u32, a: vec4f, b: array<vec4u, 3>, areaAt: u32, areaSize: u32, c: u32, d: u32 }
struct SparsePixel { radiance: vec3f, depthM: f32, transmission: vec3f, samples: u32, motionPx: u32, points: u32, emitterId: u32, flags: u32 }
@group(0) @binding(0) var<uniform> cfg: Cfg;
@group(0) @binding(1) var<storage, read> hits: array<f32>;
@group(0) @binding(2) var<storage, read_write> radiance_buf: array<SparsePixel>;
@group(0) @binding(3) var<storage, read> volume_store: array<vec4f>;`;
const light = `${head}
@compute @workgroup_size(1) fn other() { radiance_buf[0].flags = 9u; }
@compute @workgroup_size(8, 8) fn composeTile(@builtin(global_invocation_id) id: vec3u) {
  let x = (cfg.areaAt & 0xffffu) * cfg.tilePx + id.x;
  let y = (cfg.areaAt >> 16u) * cfg.tilePx + id.y;
  let pixelIdx = y * cfg.width + x;
  var sum = 0.0;
  for (var i = 0u; i <= x; i++) { sum += volume_store[u32(volume_store[i].x)].y; }
  if (cfg.hasSurfaceHits != 0u) { sum += hits[pixelIdx]; }
  radiance_buf[pixelIdx] = SparsePixel(vec3f(sum), 1.0, vec3f(0.0), 1u, 0u, 0u, 0u, 0u);
}`;
const save = (name, words) => writeFileSync(join(folder, name + '.bin'), new Uint8Array(words.buffer));

function written() {
  const uniform = new Uint32Array(64);
  uniform.set([W, H, TILE, 0, 1, 0, 1, 1]);
  save('composeUniform', uniform);
  save('hits', new Float32Array(W * H).fill(100));
  save('volumes', Float32Array.from({ length: 4 * W }, (_, i) => i % 4 === 0 ? i / 4 : 1));
  save('rays', new Float32Array(12 * W * H));
  save('light', new Float32Array(12 * W * H).fill(5));
  writeFileSync(join(folder, 'light.wgsl'), light);
  writeFileSync(join(folder, 'capture.json'), JSON.stringify({ widthPx: W, heightPx: H, passes: [{ name: 'light', entry: 'composeTile', bindings: ['composeUniform', 'hits', 'rays', 'volumes'] }] }));
}

it.runIf(able)('draws one pixel of a captured light again, with a part left out and its reads counted', async () => {
  written();
  const at = ['20', '3'], whole = await replay({ args: [folder, ...at], flags: {} });
  expect(whole.replayed.lightWm2Sr).toEqual([121, 121, 121]);
  expect(whole.captured.resolved.lightWm2Sr).toEqual([5, 5, 5]);
  const bare = await replay({ args: [folder, ...at], flags: { leave: 'solids', reads: true } });
  expect(bare.replayed).toMatchObject({ lightWm2Sr: [21, 21, 21], storeReads: 42 });
  expect(existsSync(join(folder, 'replay.png'))).toBe(false);
});

it('leaves out only a part it knows, and keeps one entry of a shader', () => {
  const uniform = new Uint32Array(64);
  uniform.set([W, H, TILE, 7]);
  const tiles = { left: 1, top: 0, wide: 1, high: 1 };
  expect(composeWords(uniform, tiles, { round: 3 })[AT.round]).toBe(3);
  expect(() => composeWords(uniform, tiles, { leave: 'moons' })).toThrow('solids, volumes, lamps, far');
  expect(() => composeWords(new Uint32Array(64), tiles)).toThrow('no frame of the light');
  expect(entryAlone(light, 'composeTile')).not.toContain('fn other');
  expect(readsCounted('let a = volume_store[volume_store[b].x + c[1]];')).toBe('let a = volume_store[counted_read(volume_store[counted_read(b)].x + c[1])];');
});
