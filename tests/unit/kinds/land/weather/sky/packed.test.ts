import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../../src/core/result';
import { unpackHalf2 } from '../../../../../../src/core/memory/f16';
import { unit } from '../../../../../../src/core/math/vec';
import { ScratchBuffers } from '../../../../../../src/engine/render/memory/scratch.gpu';
import { SkyStore } from '../../../../../../src/engine/render/picture/sky-store.gpu';
import { VolumeStore } from '../../../../../../src/engine/render/picture/volume-store';
import { cloudBlock } from '../../../../../../src/engine/render/volume/clouds/block';
import { inHalves, packSkyVolumeBound } from '../../../../../../src/engine/render/volume/clouds/pack';
import { skyReaderCode } from '../../../../../../src/engine/render/volume/clouds/reader';
import { residentSky } from '../../../../../../src/engine/render/volume/clouds/resident';
import type { VolumeBoundRecord, VolumeSpace } from '../../../../../../src/engine/render/volume/march/layout';
import { COLUMN } from '../../../../../../src/kinds/land/weather/columns/pages';
import { ACROSS, RIM } from '../../../../../../src/kinds/land/weather/columns/windows';
import { put, words } from '../../../../../../src/kinds/land/weather/sky/maker';
import { boundOf, prepareSky } from '../../../../../../src/kinds/land/weather/sky/prepare';
import { able, drawNative } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';
import { skyWriter } from '../../../../../../src/kinds/land/weather/sky/lay.gpu';
import { blurred } from '../../../../../../src/kinds/land/weather/sky/layer';
import { atOnce } from '../../../../../../src/makers/cosmos/galaxy/slices';
import { nativeMaps } from './native';
import { skyAt } from './weather';

afterEach(() => vi.unstubAllGlobals());

const read = skyReaderCode() + `
@group(0) @binding(2) var<storage, read_write> pixels: array<vec4f>;
@compute @workgroup_size(1) fn sample_page(@builtin(global_invocation_id) g: vec3u) {
  cloudFirst = bitcast<u32>(volume_store[0].x);
  let base = bitcast<u32>(cl_config(0u).w);
  let texel = cl_config(page_slot(base, 0u) + 3u).x;
  let xy = (vec2f(g.xy) - 13.5) * texel;
  let p = vec3f(xy, 0.0);
  let c = page_read(base, p);
  var liquid = 0.0;
  var ice = 0.0;
  for (var k = 0u; k < 36u; k++) {
    let at = page_cloud_at(base, p + vec3f(0.0, 0.0, (f32(k) + 0.5) * 0.5), 2.0);
    liquid += at.drops;
    ice += at.ice;
  }
  pixels[g.y * 28u + g.x] = vec4f(liquid, ice, c.c[11], page_clear_way(base, p, 0.0, 1.0));
}`;

function picture(record: VolumeBoundRecord, raw?: Uint32Array) {
  const space = { volumes: [record] } as unknown as VolumeSpace;
  const { block } = valueOf(cloudBlock(space, 'sky', 1))!;
  const store = new VolumeStore();
  store.staged = true;
  const firstBlock = store.place(block);
  const data = new Float32Array(4 * store.sky.vec4s);
  for (const { first, source } of store.sky.copies()) {
    new Uint32Array(data.buffer).set(raw!.subarray(source.firstWord, source.firstWord + source.words), first * 4);
  }
  for (const { vec4, data: part } of store.sky.stage(Infinity)) data.set(part, vec4 * 4);
  return drawNative(read, [data, Uint32Array.of(firstBlock, 0, 0, 0), new Float32Array(28 * 28 * 4)], [28, 28], 2);
}

it.skipIf(!able).each(['Earth', 'Mars', 'Venus', 'Titan'])('reads the packed %s page through the light store', async id => {
  const { core, sky, radiusKm, hours } = skyAt(id);
  const c = unit([1, 0.2, 0.1]), size = 32, halfKm = 20;
  core.lumps();
  const billows = inHalves(blurred(words(core)));
  const depthPlan = { halfKm, cells: 8, levels: 36, topKm: 18, aheadKm: 0 };
  const input = valueOf(atOnce(prepareSky({ core, billows, blurred: billows }, sky,
    { up: c, sun: c, ahead: c, sharp: 0, set: 2, texelKm: 2 },
    { fineWide: 64, fineReachKm: radiusKm, pages: [{ halfKm, size, aheadKm: 0 }],
      depths: [depthPlan] })));
  const columns = new Float32Array(size * size * COLUMN);
  const device = nativeMaps(window => {
    for (let y = 0; y < size; y++) {
      const start = ((y + RIM) * ACROSS + RIM) * COLUMN;
      columns.set(window.subarray(start, start + size * COLUMN), y * size * COLUMN);
    }
  });
  const view = { eyeKm: c, ahead: c, halfAngleCos: 1 };
  const store = new SkyStore(device, input.words, buffer => buffer.destroy()), scratch = new ScratchBuffers(device);
  const guard = store.take(0, 64, 0)!, page = store.take(1, input.words, 0)!;
  const memory = (guard.buffer as unknown as { words: Uint32Array }).words;
  memory.fill(0xdeadbeef);
  const written = valueOf(await skyWriter(device)({ input, view }, async () => succeeded({ room: (_, most) => most }),
    undefined, { scratch, reserve: () => page }));
  expect(written).toBe(guard.buffer);
  expect(memory.subarray(0, page.firstWord).every(word => word === 0xdeadbeef)).toBe(true);
  expect(memory.subarray(page.firstWord + page.words).every(word => word === 0xdeadbeef)).toBe(true);
  const raw = memory.slice(page.firstWord, page.firstWord + page.words);
  scratch.clear();
  guard.drop();
  page.drop();
  const depth = raw.subarray(input.layout.firstDepth, input.header);
  expect(depth.subarray(-(depthPlan.cells ** 2 / 2)).every(x => x === 0)).toBe(true);
  if (id === 'Earth') expect(depth.some(x => x !== 0)).toBe(true);
  const drawn = picture(residentSky(input, 1), raw);
  function packedByHand() {
    expect(core.packed(0, 0, size)).toBe(0);
    const packed = new Uint32Array(words(core).buffer);
    expect(core.spans(0)).toBe(0);
    const sheet = { c, size, halfKm, words: packed, spans: words(core) };
    return picture(packSkyVolumeBound(boundOf({ radiusKm, topKm: 19, hours, eyeDir: c, flowKmH: [0, 0, 0],
      starDir: c, sheets: [sheet], billows, isHalved: true })));
  }
  expect(core.bare()).toBe(0);
  put(core, columns);
  expect(core.page_load(...c, halfKm, size)).toBe(0);
  expect(drawn).toEqual(packedByHand());
  expect(core.bare()).toBe(0);
  expect(core.lay(...c, halfKm, size, 0)).toBe(0);
  const independent = packedByHand();
  const { cells, levels, topKm } = depthPlan;
  expect(core.sunvol_build(...c, halfKm, cells, levels, topKm, ...c)).toBe(0);
  const depths = Array.from(depth).flatMap(unpackHalf2), reference = words(core);
  expect(depths).toHaveLength(reference.length);
  const peakDepth = Math.max(...reference);
  const squared = depths.reduce((sum, value, i) => sum + (value - reference[i]!) ** 2, 0);
  if (!peakDepth) expect(squared).toBe(0);
  else expect(Math.sqrt(squared / depths.length) / peakDepth).toBeLessThan(1e-3);
  expect(independent.some(x => x > 0)).toBe(true);
  for (let channel = 0; channel < 4; channel++) {
    const old = independent.filter((_, i) => i % 4 === channel), peak = Math.max(...old);
    const square = old.reduce((sum, value, i) => sum + (value - drawn[4 * i + channel]!) ** 2, 0);
    if (peak === 0) expect(square).toBe(0);
    else expect(Math.sqrt(square / old.length) / peak).toBeLessThan(1e-3);
  }
}, 60000);
