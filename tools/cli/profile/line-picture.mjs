// A trace's lanes under one another, a bar for each span, time to the right, as a PNG written here.
import { crc32, deflateSync } from 'node:zlib';
import { bundle } from '../twin/bundle.mjs';

const WIDE = 960, NAMES = 150, ROW = 14, HEAD = 16;
const INK = [[120, 170, 255], [255, 190, 90], [130, 220, 140], [230, 130, 170], [190, 160, 250], [240, 230, 120]];
let letters;

// source: PNG specification, chunk layout and annex D (the CRC that zlib.crc32 computes)
function chunk(type, data) {
  const named = Buffer.concat([Buffer.from(type), data]), length = Buffer.alloc(4), check = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  check.writeUInt32BE(crc32(named));
  return Buffer.concat([length, named, check]);
}
function pngOf(rgba, width, height) {
  const raw = Buffer.alloc((width * 4 + 1) * height), head = Buffer.alloc(13);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export async function linePicture({ traceEvents }) {
  letters ??= (await bundle("export { GLYPHS } from './src/engine/render/drawing/dots';", {})).GLYPHS;
  const lanes = traceEvents.filter(e => e.ph === 'M').map(e => ({ name: e.args.name, spans: traceEvents.filter(s => s.ph === 'X' && s.tid === e.tid) }));
  const height = HEAD + ROW * lanes.length, rgba = new Uint8Array(WIDE * height * 4);
  const fill = (x, y, w, h, ink) => {
    for (let j = Math.max(0, y); j < Math.min(height, y + h); j++) for (let i = Math.max(0, x); i < Math.min(WIDE, x + w); i++) rgba.set([...ink, 255], (j * WIDE + i) * 4);
  };
  const write = (text, x, y) => {
    for (const sign of text) {
      const rows = (letters[sign] ?? '').split('/');
      rows.forEach((dots, j) => { for (let i = 0; i < dots.length; i++) if (dots[i] === '#') fill(x + i, y + j, 1, 1, [230, 230, 230]); });
      x += rows.reduce((wide, dots) => Math.max(wide, dots.length), 3) + 1;
    }
  };
  fill(0, 0, WIDE, height, [16, 16, 20]);
  const all = lanes.flatMap(l => l.spans), first = Math.min(...all.map(s => s.ts)), last = Math.max(...all.map(s => s.ts + s.dur));
  const each = (WIDE - NAMES - 4) / Math.max(1, last - first);
  write(((last - first) / 1000).toFixed(1) + ' ms from left to right', NAMES, 3);
  lanes.forEach((lane, row) => {
    write(lane.name, 4, HEAD + ROW * row + 3);
    lane.spans.forEach((s, i) => { fill(NAMES + Math.round((s.ts - first) * each), HEAD + ROW * row + 2, Math.max(1, Math.round(s.dur * each)), ROW - 4, INK[(row + i % 2) % INK.length]); });
  });
  return { png: pngOf(rgba, WIDE, height), width: WIDE, height };
}
