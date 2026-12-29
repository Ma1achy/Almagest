import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { resolveShaderImports } from '../../src/engine/shader-imports';
import { fieldSpectra, splitSources, uploadPoints } from '../../src/makers/galaxy/subsystems/points';
import { POINT_BYTES, POINT_PRECISE, FIELD_WORDS, PROJECTED_POINT_WORDS, PointWord, FieldWord,
  SourceArchetype, SourceFlags, Word, metaClassId, withArchetype, withClassId, withFlags } from '../../src/generated/abi';

const passes = ['points/shaders/tile-cull-count', 'volume/shaders/stellar-spectra',
  'points/shaders/tile-prefix-scatter', 'points/shaders/tile-radiative-raster', 'camera/shaders/telescope-bright'];
it.each(passes)('uses the packed point layout in %s', pass => {
  const at = 'engine/' + pass + '.wgsl';
  const shader = new WgslReflect(resolveShaderImports(readFileSync('src/' + at, 'utf8'), at));
  function layout(name: string, bytes: number, offsets: number[]) {
    const struct = shader.structs.find((s: { name: string }) => s.name === name)!;
    expect(struct.size).toBe(bytes);
    expect(struct.members.map((m: { offset: number }) => m.offset / 4)).toEqual(offsets);
  }
  layout('Point', POINT_BYTES, Object.values(PointWord));
  layout('FieldSource', FIELD_WORDS * 4, Object.values(FieldWord));
  layout('ProjectedPoint', PROJECTED_POINT_WORDS * 4, [0, 4, 6, 8]);
  if (pass.endsWith('stellar-spectra')) {
    const bindings = shader.storage.map((s: { name: string; binding: number }) => [s.name, s.binding]);
    expect(Object.fromEntries(bindings)).toEqual({
      fields: 2, points: 3, band_lut: 4, stellar_weights: 5, dust_emit: 6, peak: 11, partial_sums: 12,
    });
  }
});

it('keeps interleaved rows and their packed words intact at nonzero offsets', () => {
  const records = new Float32Array(16 * 5).subarray(16);
  const words = new Uint32Array(records.buffer, records.byteOffset, records.length);
  const star = withArchetype(withClassId(0, 2), SourceArchetype.POINT_STAR);
  words[3] = withFlags(0, SourceFlags.IS_FOREGROUND_STAR);
  words[16 + Word.spec23] = 0x7f812345;
  words[32 + Word.meta] = star;
  records[32 + Word.quat + 3] = 2;
  words[32 + Word.seed_id] = 0xff800001;
  records[32 + Word.scale] = .25;
  words[48 + Word.seed_id] = 123;
  const { fields, points } = splitSources(records, 4);
  expect(fields.count).toBe(2);
  const spectra = fieldSpectra(fields.sources);
  expect(spectra[FieldWord.spec23]).toBe(0x7f812345);
  expect(spectra[FIELD_WORDS + FieldWord.seed_id]).toBe(123);
  const queue = { writeBuffer(_: GPUBuffer, at: number, buffer: ArrayBuffer, offset: number, size: number) {
    expect([at, size]).toEqual([POINT_BYTES * 5, POINT_BYTES]);
    const packed = new Uint32Array(buffer, offset, size / 4);
    expect(packed[PointWord.meta]).toBe(star | POINT_PRECISE);
    expect(metaClassId(packed[PointWord.meta]!)).toBe(2);
    expect(packed[PointWord.colour]).toBe(0x3e800000);
    expect(packed[PointWord.seed_id]).toBe(0xff800001);
  } };
  expect.assertions(8);
  uploadPoints(queue as GPUQueue, {} as GPUBuffer, 5, points, 1, 1);
});
