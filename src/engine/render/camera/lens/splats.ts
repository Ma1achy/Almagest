import { Table } from '../../../../core/memory/table';
import type { GpuBrightSource } from '../picture-layout';
import type { LensOpening } from './opening';
import { pupilIntegral, type Detector, type PixelPower } from './pupil-integral';

export const splatLayout = new Table('SPLAT', {
  share: ['red', 'green', 'blue', 'source'],
  line: ['infinityXPx', 'infinityYPx', 'xPxPerD', 'yPxPerD'],
} as const);

export const binLayout = new Table('BIN', {
  span: ['first', 'count', 'debit', 'taps'],
} as const);

interface Hit {
  cell: PixelPower;
  source: number;
}

interface Frame {
  width: number;
  height: number;
  stride: number;
}

export function sensorSplats(opening: LensOpening, detector: Detector, frame: Frame, sources: readonly GpuBrightSource[], side: number) {
  const tile = 8;
  const across = Math.ceil(frame.width / tile);
  const down = Math.ceil(frame.height / tile);
  interface Bin { hits: Hit[]; taps: { source: number; share: number }[] }
  const bins = new Map<number, Map<number, Bin>>();
  function at(x: number, y: number) {
    const key = Math.floor(y / tile) * across + Math.floor(x / tile);
    let bin = bins.get(key);
    if (!bin) bins.set(key, bin = new Map());
    const offset = y % tile * tile + x % tile;
    let pixel = bin.get(offset);
    if (!pixel) bin.set(offset, pixel = { hits: [], taps: [] });
    return pixel;
  }

  const scalePx = opening.paraxial.effectiveFocalLengthMm / detector.pitchMm;
  let count = 0;
  let peak = 0;
  for (const [source, point] of sources.entries()) {
    for (let y = Math.max(0, Math.floor(point.yPx)); y < frame.height && y <= Math.ceil(point.yPx); y++) {
      for (let x = Math.max(0, Math.floor(point.xPx)); x < frame.width && x <= Math.ceil(point.xPx); x++) {
        const share = (1 - Math.abs(point.xPx - x)) * (1 - Math.abs(point.yPx - y));
        at(x, y).taps.push({ source, share });
      }
    }
    const rows = pupilIntegral(opening, detector, point, side, false, frame);
    for (const [y, row] of rows) {
      for (const [x, cell] of row) {
        const { hits } = at(x, y);
        hits.push({ cell, source });
        count++;
        peak = Math.max(peak, hits.length);
      }
    }
  }
  const directory = across * down;
  const first = directory + bins.size * tile * tile;
  const data = new Float32Array(4 * (first + count * splatLayout.rows));
  let start = directory;
  let index = first;
  const debits: { source: number; share: number }[][] = [];
  for (const [key, bin] of bins) {
    binLayout.write({ span: { first: start, count: bin.size, debit: 0, taps: 0 } }, data, key);
    for (const [offset, { hits, taps }] of bin) {
      const debit = debits.length;
      if (taps.length) debits.push(taps);
      binLayout.write({ span: { first: index, count: hits.length, debit, taps: taps.length } }, data, start + offset);
      for (const { cell, source } of hits) {
        const point = sources[source]!;
        const xPxPerD = -cell.pupilXMm * 1e-3 * scalePx;
        const yPxPerD = -cell.pupilYMm * 1e-3 * scalePx;
        splatLayout.write({
          share: { red: cell.red, green: cell.green, blue: cell.blue, source },
          line: {
            infinityXPx: point.xPx - xPxPerD / point.depthM,
            infinityYPx: point.yPx - yPxPerD / point.depthM, xPxPerD, yPxPerD,
          },
        }, data, index);
        index += splatLayout.rows;
      }
    }
    start += tile * tile;
  }
  return { data, tile, across, count, peak, debits };
}
