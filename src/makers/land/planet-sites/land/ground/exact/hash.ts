import { crc32 } from '../../../../../../core/math/crc32';
import type { LivingSheet } from '../../../living/ground/relief';
import type { GroundPatch } from '../held';
import type { Matter, Sheet } from '../relief';

export interface SheetDigest {
  readonly heightCrc: string;
  readonly fieldsCrc: string;
  readonly fieldCrcs: Readonly<Record<string, string>>;
  readonly matterCrc: string | null;
  readonly combinedCrc: string;
  readonly sampleCount: number;
  readonly minHeightM: number;
  readonly maxHeightM: number;
}

export interface PatchDigest {
  readonly heightCrc: string;
  readonly sharesCrc: string;
  readonly watersCrc: string;
  readonly combinedCrc: string;
  readonly sampleCount: number;
}

export function formatCrc32(value: number): string {
  return (value >>> 0).toString(16).padStart(8, '0');
}

function writeFloat64Into(view: DataView, offset: number, values: ArrayLike<number>): number {
  for (let i = 0; i < values.length; i++) {
    view.setFloat64(offset, values[i]!, true);
    offset += 8;
  }
  return offset;
}

function writeFloat32Into(view: DataView, offset: number, values: ArrayLike<number>): number {
  for (let i = 0; i < values.length; i++) {
    view.setFloat32(offset, values[i]!, true);
    offset += 4;
  }
  return offset;
}

export function hashFloat64(values: ArrayLike<number>): string {
  const bytes = new Uint8Array(values.length * 8);
  writeFloat64Into(new DataView(bytes.buffer), 0, values);
  return formatCrc32(crc32(bytes));
}

export function hashFloat32(values: ArrayLike<number>): string {
  const bytes = new Uint8Array(values.length * 4);
  writeFloat32Into(new DataView(bytes.buffer), 0, values);
  return formatCrc32(crc32(bytes));
}

function hashAscii(text: string): string {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return formatCrc32(crc32(bytes));
}

function isLivingSheet(patch: Sheet): patch is LivingSheet {
  return 'water' in patch && 'warm' in patch && 'rain' in patch && 'damp' in patch;
}

export function hashMatterSamples(samples: readonly Matter[]): string {
  let totalDoubles = 0;
  for (const sample of samples) {
    totalDoubles += sample.share.length + 5 + (sample.wet !== undefined ? 1 : 0) + (sample.water !== undefined ? 1 : 0);
  }
  const bytes = new Uint8Array(totalDoubles * 8);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  for (const sample of samples) {
    offset = writeFloat64Into(view, offset, sample.share);
    view.setFloat64(offset, sample.loose, true);
    offset += 8;
    offset = writeFloat64Into(view, offset, sample.cover);
    if (sample.wet !== undefined) {
      view.setFloat64(offset, sample.wet, true);
      offset += 8;
    }
    if (sample.water !== undefined) {
      view.setFloat64(offset, sample.water, true);
      offset += 8;
    }
  }
  return formatCrc32(crc32(bytes));
}

export function hashSheet(patch: Sheet, samples?: readonly Matter[]): SheetDigest {
  const heightCrc = hashFloat64(patch.h);
  const living = isLivingSheet(patch);
  const f32Count = patch.lost.length + patch.age.length + patch.fresh.length + patch.held.length
    + patch.wake.length + patch.rubble.length
    + (living ? patch.water.length + patch.warm.length + patch.rain.length + patch.damp.length + patch.crest.length : 0);
  const fieldBytes = new Uint8Array(f32Count * 4 + patch.m.length * 8);
  const view = new DataView(fieldBytes.buffer);
  let offset = 0;
  offset = writeFloat32Into(view, offset, patch.lost);
  offset = writeFloat32Into(view, offset, patch.age);
  offset = writeFloat32Into(view, offset, patch.fresh);
  offset = writeFloat32Into(view, offset, patch.held);
  offset = writeFloat32Into(view, offset, patch.wake);
  offset = writeFloat32Into(view, offset, patch.rubble);
  offset = writeFloat64Into(view, offset, patch.m);
  if (living) {
    offset = writeFloat32Into(view, offset, patch.water);
    offset = writeFloat32Into(view, offset, patch.warm);
    offset = writeFloat32Into(view, offset, patch.rain);
    offset = writeFloat32Into(view, offset, patch.damp);
    writeFloat32Into(view, offset, patch.crest);
  }
  const fieldsCrc = formatCrc32(crc32(fieldBytes));
  const { lost, age, fresh, held, wake, rubble, m } = patch, columns = m.length / patch.h.length;
  const fieldCrcs = Object.fromEntries([
    ...Object.entries({ lost, age, fresh, held, wake, rubble }).map(([name, values]) => [name, hashFloat32(values)]),
    ...Array.from({ length: columns }, (_, c) => ['m' + c, hashFloat64(m.filter((_, i) => i % columns === c))]),
  ]) as Record<string, string>;
  const matterCrc = samples ? hashMatterSamples(samples) : null;
  let minHeightM = Infinity;
  let maxHeightM = -Infinity;
  for (let i = 0; i < patch.h.length; i++) {
    const heightM = patch.h[i]!;
    if (heightM < minHeightM) minHeightM = heightM;
    if (heightM > maxHeightM) maxHeightM = heightM;
  }
  const combinedCrc = hashAscii(
    `${patch.x0},${patch.y0},${patch.nx},${patch.ny}|${heightCrc}|${fieldsCrc}|${matterCrc ?? '-'}`,
  );
  return {
    heightCrc,
    fieldsCrc,
    fieldCrcs,
    matterCrc,
    combinedCrc,
    sampleCount: patch.h.length,
    minHeightM,
    maxHeightM,
  };
}

export function hashGroundPatch(patch: GroundPatch): PatchDigest {
  const heightCrc = hashFloat64(patch.heightM);
  const sharesCrc = hashFloat32(patch.shares);
  const watersCrc = hashFloat32(patch.waters);
  const combinedCrc = hashAscii(`${patch.heightM.length}|${heightCrc}|${sharesCrc}|${watersCrc}`);
  return {
    heightCrc,
    sharesCrc,
    watersCrc,
    combinedCrc,
    sampleCount: patch.heightM.length,
  };
}
