import { expect, it } from 'vitest';
import { packSkyBuffers } from '../../../../../../src/engine/render/volume/clouds/pack';
import { pageBlocks, PAGE_WORDS } from '../../../../../../src/engine/render/volume/clouds/page-blocks';
import pages from '../../../../../../src/engine/render/volume/clouds/pages.wgsl?raw';
import config from '../../../../../../src/engine/render/volume/clouds/config.wgsl?raw';
import { drawNative } from '../../../../helpers/native';

const probe = `
@group(0) @binding(0) var<storage, read> sheet: array<vec4u>;
@group(0) @binding(1) var<storage, read> data: array<f32>;
@group(0) @binding(2) var<storage, read_write> decoded: array<u32>;
fn cl_page_word(at: u32) -> f32 { return data[at]; }
${config.match(/const CLOUD_WORDS:.*;/)![0]}
${pages.slice(pages.indexOf('fn page_slot('), pages.indexOf('fn page_uv('))}
${pages.slice(pages.indexOf('fn page_word('), pages.indexOf('struct PageRows'))}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sat = sheet[page_slot(0u, 0u) + 4u];
  var saved: PageBlock;
  var codes = page_codes(sat, id.xy, &saved);
  for (var i = 0u; i < CLOUD_WORDS; i++) { decoded[(id.y * sat.z + id.x) * CLOUD_WORDS + i] = codes[i]; }
}`;

it('reads all eight words exactly, including partial blocks and a page cheaper to store directly', () => {
  const size = 72;
  for (const repeated of [true, false]) {
    const words = Uint32Array.from({ length: size * size * 8 }, (_, i) => {
      const cell = i >> 3, field = i % 8;
      const index = repeated ? cell % [1, 2, 7, 29, 126, 500, 1025, 4096][field]! : cell;
      return (field << 29) | index;
    });
    const packed = packSkyBuffers({ radiusKm: 6371, topKm: 19, hours: 48, eyeDir: [1, 0, 0], flowKmH: [0, 0, 0],
      starDir: [1, 0, 0], billows: new Float32Array(4), sheets: [{ c: [1, 0, 0], halfKm: 9000, size, words, spans: new Float32Array(8) }] });
    expect(packed.pages.length < words.length).toBe(repeated);
    const read = drawNative(probe, [packed.config, packed.pages, new Uint32Array(words.length)], [size, size], 2);
    expect(Buffer.from(read.buffer).equals(Buffer.from(words.buffer))).toBe(true);
  }
});

it('reads one header per run of corners and no indices for constant fields', () => {
  const size = 128;
  const words = Uint32Array.from({ length: size * size * 8 }, (_, i) => Math.floor(i / (64 * 8)) % 2 + i % 8);
  const packed = packSkyBuffers({ radiusKm: 6371, topKm: 19, hours: 48, eyeDir: [1, 0, 0], flowKmH: [0, 0, 0],
    starDir: [1, 0, 0], billows: new Float32Array(4), sheets: [{ c: [1, 0, 0], halfKm: 9000, size, words, spans: new Float32Array(8) }] });
  const count = probe.slice(0, probe.indexOf('  var codes')).replace('return data[at];', 'decoded[0]++; return data[at];') + `
  for (var i = 0u; i < 16u; i++) {
    let xy = vec2u(62u + i % 4u, 5u);
    let codes = page_codes(sat, xy, &saved);
    decoded[i + 1u] = codes[0];
  }
}`;
  const read = drawNative(count, [packed.config, packed.pages, new Uint32Array(17)], [1, 1], 1);
  const result = new Uint32Array(read.buffer);
  expect(result[0]).toBe(8 * 8 + 16 * 8);
  expect([...result.slice(1)]).toEqual(Array.from({ length: 16 }, (_, i) => Number(i % 4 >= 2)));
});

it('keeps first occurrence order when three palette entries collide at the last slot', () => {
  // source: latticeFinish(word) & 8191 is 8191 for all three words.
  const collision = [6500, 17081, 19236];
  const size = 64, words = Uint32Array.from({ length: size * size * 8 }, (_, i) => collision[(i >> 3) % 3]!);
  const packed = packSkyBuffers({ radiusKm: 6371, topKm: 19, hours: 48, eyeDir: [1, 0, 0], flowKmH: [0, 0, 0],
    starDir: [1, 0, 0], billows: new Float32Array(4), sheets: [{ c: [1, 0, 0], halfKm: 9000, size, words, spans: new Float32Array(8) }] });
  const data = new Uint32Array(packed.pages.buffer);
  const first = data[0]! >>> 4;
  expect([...data.slice(first, first + collision.length)]).toEqual(collision);
  const read = drawNative(probe, [packed.config, packed.pages, new Uint32Array(words.length)], [size, size], 2);
  expect(Buffer.from(read.buffer).equals(Buffer.from(words.buffer))).toBe(true);
});

it('packs transferred row bands directly with the same words as a contiguous page', () => {
  const size = 72, stride = size * PAGE_WORDS;
  for (const repeat of [true, false]) {
    const words = Uint32Array.from({ length: size * stride }, (_, i) => repeat ? i % 19 : i);
    const bands = [words.slice(0, 16 * stride), words.slice(16 * stride, 56 * stride), words.slice(56 * stride)];
    const packed = pageBlocks([{ size, words: bands }]);
    expect(packed).toEqual(pageBlocks([{ size, words }]));
    const sky = packSkyBuffers({ radiusKm: 6371, topKm: 19, hours: 48, eyeDir: [1, 0, 0], flowKmH: [0, 0, 0],
      starDir: [1, 0, 0], billows: new Float32Array(4), sheets: [{ c: [1, 0, 0], halfKm: 9000, size, words: packed.words, blockSide: packed.side, spans: new Float32Array(8) }] });
    expect(sky.pages.buffer).toBe(packed.words.buffer);
  }
});
