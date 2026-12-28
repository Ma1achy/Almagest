import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { decodePngBuffer, pngBytes, readPng, writePng } from './png.mjs';
import { png } from '../measure/observe/png';
import { pngBytes as drawnPngBytes } from '../studies/drawn/files';

it('round-trips RGB and RGBA PNGs cleanly through tools/cli/png.mjs', () => {
  const rgb = Uint8Array.from([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
  const rgbBuf = pngBytes(2, 2, rgb, { channels: 3 });
  expect(decodePngBuffer(rgbBuf)).toEqual({ w: 2, h: 2, ch: 3, data: rgb });

  const rgba = Uint8Array.from([1, 2, 3, 255, 4, 5, 6, 128]);
  const rgbaBuf = pngBytes(2, 1, rgba, { channels: 4 });
  expect(decodePngBuffer(rgbaBuf)).toEqual({ w: 2, h: 1, ch: 4, data: rgba });

  expect(decodePngBuffer(drawnPngBytes(2, 2, rgb))).toEqual({ w: 2, h: 2, ch: 3, data: rgb });

  const dir = mkdtempSync(join(tmpdir(), 'cli-png-'));
  try {
    const out1 = join(dir, 'nested', 'a.png');
    writePng(out1, 2, 2, rgb);
    expect(readPng(out1)).toEqual({ w: 2, h: 2, ch: 3, data: rgb });

    const out2 = join(dir, 'b.png');
    png(out2, 2, 2, rgb);
    expect(readPng(out2)).toEqual({ w: 2, h: 2, ch: 3, data: rgb });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
