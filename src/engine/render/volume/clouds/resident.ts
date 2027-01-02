import { broken } from '../../../../core/result';
import type { VolumeBoundRecord } from '../march/layout';
import { pageSlot } from './pack';
import type { ReservedSky } from './reserve';

export function residentSky({ layout, record, words }: ReservedSky, id: number): VolumeBoundRecord {
  const starts = [...layout.pages.map(page => page.firstWord), layout.firstDepth];
  const resident = starts.map((firstWord, index) => ({ firstWord, id, words: (starts[index + 1] ?? words) - firstWord }));
  const config = record.extras![0] as Float32Array;
  const head = new Uint32Array(config.buffer, config.byteOffset, config.length);
  const offsets = record.offsets!.map(offset => {
    const at = head[offset.word]! * offset.wordsPerUnit;
    const buffer = resident.findIndex(({ firstWord, words }) => firstWord <= at && at < firstWord + words);
    if (buffer < 0) broken('Reserve every table named by the sky');
    return { ...offset, buffer };
  });
  return { ...record, resident, offsets };
}

export function finerPage(before: VolumeBoundRecord, next: VolumeBoundRecord, index: number): VolumeBoundRecord | undefined {
  if (!before.resident || before.resident.length !== next.resident?.length) return;
  const config = (before.extras![0] as Float32Array).slice(), source = next.extras![0] as Float32Array;
  const head = new Uint32Array(config.buffer), incoming = new Uint32Array(source.buffer, source.byteOffset, source.length);
  // source: packSkyBuffers, header counts, axes and five rows per sheet. Only identical dated footprints with no grown ownership can exchange a sheet alone.
  if (head[5] || incoming[5] || config[2] !== source[2]) return;
  const start = 4 * pageSlot(index), end = 4 * pageSlot(index + 1);
  if (source[start + 12]! >= config[start + 12]!) return;
  if (!config.subarray(12, 24).every((v, i) => v === source[i + 12])) return;
  if (!config.subarray(start, start + 12).every((v, i) => v === source[start + i])) return;
  if (Math.fround(source[start + 12]! * source[start + 13]!) !== Math.fround(config[start + 12]! * config[start + 13]!)) return;
  config.set(source.subarray(start, end), start);
  head[6] = 0;
  const resident = [...before.resident];
  resident[index] = next.resident[index]!;
  return { ...before, extras: [config], resident };
}
