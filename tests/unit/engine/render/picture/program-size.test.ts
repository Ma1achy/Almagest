import { expect, it } from 'vitest';
import type { Space, VolumeShaderPart } from '../../../../../src/engine/render/picture/contract';
import { composeCode } from '../../../../../src/engine/render/picture/shader-code';
import { airPart } from '../../../../../src/engine/render/volume/air/part';
import { galaxyPart } from '../../../../../src/engine/render/volume/galaxies/part';
import { waterPart } from '../../../../../src/engine/render/waters/part';
import { sheetPart } from '../../../../../src/kinds/cosmos/ring/sheets/part';
import { giantPart } from '../../../../../src/kinds/land/planet/giants/globe/part';
import { programSize, storeReads } from './program-size';

// source: OURS, inlined as SwiftShader and Metal compile it; galaxy, air, clouds and water in one text were 425 703 lines and no browser built them
const BUDGET: Readonly<Record<string, readonly [Space, readonly VolumeShaderPart[], number, number]>> = {
  'deep space': ['deep', [galaxyPart], 8_000, 560],
  'air and clouds': ['body', [airPart], 25_000, 860],
  'air alone': ['body', [airPart.cloudless], 14_000, 700],
  'air and water': ['body', [airPart.cloudless, waterPart.cloudless], 30_000, 850],
  'a giant': ['body', [giantPart], 8_000, 560],
  // source: OURS, relief that called its height from seven places had 7 115 lines and took SwiftShader over 4 GB
  'rings': ['body', [sheetPart], 4_800, 500],
  'a giant with rings': ['body', [giantPart, sheetPart], 8_000, 560],
  'air, clouds and water': ['body', [airPart, waterPart], 50_000, 950],
};

it.each(Object.entries(BUDGET))('keeps the program of %s in its budget, with eight storage buffers', (_, [space, parts, lines, branches]) => {
  const code = composeCode(parts, space), size = programSize(code, 'composeTile');
  expect(size.inlined).toBeLessThan(lines);
  expect(size.branches).toBeLessThan(branches);
  expect(code.match(/var<storage/g)).toHaveLength(8);
  for (const other of ['fn galGo', 'fn airInterval']) expect(code.includes(other)).toBe(parts.some(({ modules }) => modules.some(code => code.includes(other))));
});

// source: OURS, SwiftShader on x86 writes a dozen branches for each read of a store: the air alone built in 210 s from 669 reads, and with 1 030 it had not after 130 s
it('reads the head of an air once along a ray, not wherever it is wanted', () => {
  expect(storeReads(composeCode([airPart.cloudless], 'body'), 'composeTile')).toBeLessThan(700);
});

it('counts a read of a store in every place its function is called from', () => {
  const code = '@group(0) @binding(0) var<storage, read> kept: array<f32>;\nfn one(i: u32) -> f32 { return kept[i]; }\nfn two() -> f32 { return one(0u) + one(1u); }\n@compute fn main() { x = two() + kept[2]; }';
  expect(storeReads(code, 'main')).toBe(3);
});

it('counts a call once for each place that makes it', () => {
  const code = 'fn a() {\n  x = 1;\n}\nfn b() { a(); a(); }\n@compute fn main() {\n  if (y) { b(); }\n}';
  expect(programSize(code, 'main')).toEqual({ lines: 7, branches: 1, inlined: 10 });
});
