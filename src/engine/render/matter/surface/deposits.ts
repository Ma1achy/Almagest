import { rest } from '../../../../core/memory/rested';
import { passes } from '../../../run/level/passing';
import type { Waves } from '../../../run/level/waves';
import { heard } from '../../../../core/workers/spawn';
import { profileMs } from '../../../../core/tape/profile';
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

// source: ESTIMATE, a refused page is asked for again after so long
const AGAIN_MS = 30_000;
// source: ESTIMATE, the pages of a few sights that the eye has turned from, 800 bytes each
const MOST_RESTED = 2048;

interface DepositPage { used: boolean; heights: Float32Array; stamp: string; asked: boolean; answer?: Answer<Float32Array>; failedMs?: number; bare?: true; from?: Float32Array; to?: Float32Array; share: number; atS?: number }
// source: answers.ts, the sixth number of a node is its temperature, and nought is none
const KELVIN = 5, HEIGHT = 7;

// source: OURS, what is laid on ground that is shown already comes by the fade of everything that arrives
function goesOn(page: DepositPage, to: Float32Array, waves: Waves): Float32Array | undefined {
  const { passing } = waves, comes = () => passes(passing, page.share, 1, page.atS);
  if (page.to !== to) {
    const from = page.to ? laidNow(page) : page.bare && new Float32Array(to.length), moves = !!from && from.some((value, i) => i % DEPOSIT_WORDS !== HEIGHT && value !== to[i]);
    if (moves && !waves.takes()) page.share = comes();
    else Object.assign(page, { from, to, share: moves ? passes(passing, 0, 1, passing?.nowS) : 1 });
  } else page.share = comes();
  return page.to && laidNow(page);
}
function laidNow({ from, to, share }: DepositPage): Float32Array {
  return !from || share >= 1 ? to! : to!.map((value, i) => i % DEPOSIT_WORDS === KELVIN && from[i]! <= 0 ? value : from[i]! + share * (value - from[i]!));
}
export type DepositPages = Map<string, DepositPage>;

// source: OURS, `kept` outlives the reading of its ground: a page shows what it was given last until the answer for its new date or heights is there
export function depositPages(sample: Sample | DepositReader, waves: Waves, kept: DepositPages = new Map(), stamp = '') {
  let running = 0;
  const asking = ({ asked }: DepositPage) => asked;
  return (soil: FlatFrame['scene']['soil'], batch: SoilBatch, radiusM: number, wake?: () => void): Answer<boolean> => {
    const { words, floats } = soil;
    let waiting = false, fault: Answer<boolean> | undefined;
    const nowS = waves.passing?.nowS;
    for (let slot = batch.firstPage; slot < batch.firstPage + batch.pages; slot++) {
      const start = slot * SOIL_WORDS, at = start + SOIL_WORDS - SOIL_NODES * DEPOSIT_WORDS;
      const face = words[start + 4]!, level = words[start + 5]!, x = words[start + 6]!, y = words[start + 7]!;
      const key = [face, level, x, y, radiusM].join('/');
      const heightAt = (i: number) => floats[at + i * DEPOSIT_WORDS + 7]!;
      let page = kept.get(key);
      if (!page) kept.set(key, page = { used: true, heights: new Float32Array(0), stamp, asked: false, share: 1, atS: nowS });
      page.used = true;
      const tired = page.failedMs !== undefined && profileMs() - page.failedMs >= AGAIN_MS;
      if (!page.asked && (tired || page.stamp !== stamp || !page.heights.length || page.heights.some((value, i) => value !== heightAt(i)))) {
        const tile = { face, level, i: x, j: y }, one = page;
        const take = (answer: Answer<Float32Array>) => {
          one.failedMs = answer.ok ? undefined : profileMs();
          if (answer.ok || !one.answer?.ok) one.answer = answer;
        };
        if (typeof sample === 'function' || !running && ![...kept.values()].some(asking)) {
          page.heights = Float32Array.from({ length: SOIL_NODES }, (_, i) => heightAt(i));
          page.stamp = stamp;
          if (typeof sample === 'function') take(readDeposits(sample, tile, radiusM, floats.subarray(at)));
          else {
            running++;
            page.asked = true;
            heard(sample.request(tile, radiusM, floats.slice(at, start + SOIL_WORDS)).then(take).finally(() => {
              running--;
              one.asked = false;
              wake?.();
            }), 'Reading ground deposits');
          }
        }
      }
      if (page.asked || page.stamp !== stamp || !page.answer) waiting = true;
      if (!page.answer?.ok) { page.bare = true; page.atS = nowS; }
      if (!page.answer) continue;
      // source: OURS, a page whose deposits are refused lies there with the soil it has, and all others get theirs
      if (!page.answer.ok) { fault ??= page.answer; continue; }
      const fields = goesOn(page, page.answer.value, waves);
      page.atS = nowS;
      if (page.share < 1 || page.to !== page.answer.value) waiting = true;
      if (!fields) continue;
      if (fields.some((value, i) => i % DEPOSIT_WORDS !== 7 && value !== floats[at + i])) {
        for (let i = 0; i < fields.length; i++) if (i % DEPOSIT_WORDS !== 7) floats[at + i] = fields[i]!;
        soil.dirty(at, start + SOIL_WORDS);
      }
    }
    rest(kept, { most: MOST_RESTED });
    return waiting ? succeeded(true) : fault ?? succeeded(false);
  };
}
