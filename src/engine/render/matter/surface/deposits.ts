import { heard } from '../../../../core/workers/spawn';
import type { GroundSamples } from '../gives';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { succeeded, unhandled } from '../../../../core/result';
import { CELLS, direction, nodeAt, texelM } from '../../../../core/math/geometry/cube';
import type { Answer, Face, Faces } from '../../../../universe/address/faces';
import type { FlatFrame } from '../../frame/hosts';
import type { SoilBatch } from '../../frame/soil';
import { DEPOSIT_WORDS, GROUND_SIDE, SOIL_WORDS, SOIL_NODES } from './soil';

type Catalogue = Faces['substances'] extends Face<infer T> ? T : never;
type Sample = NonNullable<Catalogue['deposits']>;

export const readDeposits = (...from: Parameters<typeof depositSteps>): Answer<Float32Array> => atOnce(depositSteps(...from));

export function* depositSteps(sample: Sample, { face, level, i: x, j: y }: GroundSamples['tile'], radiusM: number, stored: Float32Array): Generator<void, Answer<Float32Array>> {
  const cellM = texelM(radiusM, level) * CELLS / GROUND_SIDE;
  const coordinate = (tile: number, node: number) => nodeAt(level, tile * CELLS + node * CELLS / GROUND_SIDE);
  const fields = new Float32Array(SOIL_NODES * DEPOSIT_WORDS);
  for (let i = 0; i < SOIL_NODES; i++) {
    if (i) yield;
    const u = coordinate(x, i % (GROUND_SIDE + 1)), v = coordinate(y, Math.floor(i / (GROUND_SIDE + 1)));
    const offset = i * DEPOSIT_WORDS;
    const heightM = stored[offset + 7]!;
    fields[offset + 7] = heightM;
    const { minerals, climate, waters, transport } = sample({ direction: direction(face, u, v), heightM, cellM });
    for (const result of [minerals, climate, waters]) if (!result.ok) {
      const fault = result.error;
      switch (fault.kind) {
        case 'part-not-in-yet': case 'not-in-yet': case 'nothing-there': case 'off': break;
        case 'not-loaded': case 'outside-law': case 'circle': return result;
        default: return unhandled(fault);
      }
    }
    if (minerals.ok) {
      const { weathering, grainM, roughness } = minerals.value;
      fields.set([weathering, grainM, roughness, 1], offset);
    }
    if (climate.ok) {
      const { soilWetness, kelvin, snowCover } = climate.value;
      fields.set([soilWetness, kelvin, snowCover], offset + 4);
    }
    if (waters.ok) fields[offset + 4] = Math.max(fields[offset + 4]!, waters.value.shoreWetnessShare);
    if (waters.ok && waters.value.bodyKind === 'sea') {
      const { highWaterM, tidalRangeM, significantHeightM, swashDepthM } = waters.value;
      fields.set([highWaterM, tidalRangeM, significantHeightM, swashDepthM], offset + 12);
    }
    if (transport.ok) {
      fields.set([...transport.value.velocityMS, Number(transport.value.by === 'water')], offset + 8);
    }
  }
  return succeeded(fields);
}

export function pageReadings(sample: Sample) {
  const pages = new WeakMap<GroundSamples, Float32Array>();
  return (page: GroundSamples, rows: Uint32Array): Answer<Float32Array> => {
    const stored = new Float32Array(rows.buffer, rows.byteOffset, rows.length).subarray(-SOIL_NODES * DEPOSIT_WORDS);
    const prior = pages.get(page);
    if (prior && !prior.some((value, i) => i % DEPOSIT_WORDS === 7 && value !== stored[i])) return succeeded(prior);
    const sampled = readDeposits(sample, page.tile, page.radiusM, stored);
    if (sampled.ok) pages.set(page, sampled.value);
    return sampled;
  };
}

export interface DepositReader {
  request(tile: GroundSamples['tile'], radiusM: number, stored: Float32Array): Promise<Answer<Float32Array>>;
}

export function depositPages(sample: Sample | DepositReader) {
  type Entry = { heights: Float32Array; answer?: Answer<Float32Array> };
  const cached = new Map<string, Entry>();
  let running = 0;
  return (soil: FlatFrame['scene']['soil'], batch: SoilBatch, radiusM: number, wake?: () => void): Answer<boolean> => {
    const { words, floats } = soil;
    let waiting = false;
    const active = new Set<string>();
    for (let slot = batch.firstPage; slot < batch.firstPage + batch.pages; slot++) {
      const start = slot * SOIL_WORDS;
      const face = words[start + 4]!, level = words[start + 5]!;
      const x = words[start + 6]!, y = words[start + 7]!;
      const key = [face, level, x, y, radiusM].join('/');
      active.add(key);
      const at = start + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS;
      let page = cached.get(key);
      if (!page || page.heights.some((value, i) => value !== floats[at + i * DEPOSIT_WORDS + 7])) {
        const tile = { face, level, i: x, j: y };
        if (typeof sample !== 'function' && running) { waiting = true; continue; }
        const heights = Float32Array.from({ length: SOIL_NODES }, (_, i) => floats[at + i * DEPOSIT_WORDS + 7]!);
        const entry: Entry = { heights };
        cached.set(key, page = entry);
        if (typeof sample === 'function') entry.answer = readDeposits(sample, tile, radiusM, floats.subarray(at));
        else {
          running++;
          heard(sample.request(tile, radiusM, floats.slice(at, start + SOIL_WORDS)).then(answer => {
            running--;
            entry.answer = answer;
            wake?.();
          }), 'Reading ground deposits');
        }
      }
      if (!page.answer) { waiting = true; continue; }
      if (!page.answer.ok) return page.answer;
      const fields = page.answer.value;
      if (fields.some((value, i) => value !== floats[at + i])) {
        floats.set(fields, at);
        soil.dirty(at, start + SOIL_WORDS);
      }
    }
    for (const key of cached.keys()) if (!active.has(key)) cached.delete(key);
    return succeeded(waiting);
  };
}
