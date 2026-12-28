import { exp } from '../../../../core/math/det';
import { byName } from '../../../../core/random/chain';
import { streamOf } from '../../../../core/stream/index';
import { words } from '../../../../universe/time/clock';
import { broken } from '../../../../core/result';
import { floorDiv } from './grid';
import type { MindRecord } from '../record';

export interface BeingId {
  readonly regionAddress: string;
  readonly speciesId: string;
  readonly groupIndex: number;
  readonly slotIndex: number;
  readonly bornYear: bigint;
  readonly key: string;
}

export interface SlotLifeSpan {
  readonly id: BeingId;
  readonly bornYear: bigint;
  readonly diedYear: bigint;
}

export function formatBeingKey(
  regionAddress: string,
  speciesId: string,
  groupIndex: number,
  slotIndex: number,
  bornYear: bigint,
): string {
  return `${regionAddress}/${speciesId}:${groupIndex}:${slotIndex}@${bornYear.toString()}`;
}

export function makeBeingId(
  regionAddress: string,
  speciesId: string,
  groupIndex: number,
  slotIndex: number,
  bornYear: bigint,
): BeingId {
  return {
    regionAddress,
    speciesId,
    groupIndex,
    slotIndex,
    bornYear,
    key: formatBeingKey(regionAddress, speciesId, groupIndex, slotIndex, bornYear),
  };
}

const speciesSeedCache = new Map<string, number>();

function slotSeedOf(regionSeed: number, speciesId: string, groupIndex: number, slotIndex: number): number {
  const cacheKey = `${regionSeed >>> 0}:${speciesId}`;
  let speciesSeed = speciesSeedCache.get(cacheKey);
  if (speciesSeed === undefined) {
    speciesSeed = byName(regionSeed >>> 0, 'species', speciesId);
    if (speciesSeedCache.size >= 512) speciesSeedCache.clear();
    speciesSeedCache.set(cacheKey, speciesSeed);
  }
  return streamOf(streamOf(speciesSeed, 0x67727030, groupIndex), 0x736c6f74, slotIndex);
}

// source: 8x max lifespan rejection-sampled renewal window so boundary truncation never skews mortality ages (OLD-exact-minds plan.rs)
export function lifeWindowYears(record: MindRecord): bigint {
  return BigInt(Math.max(16, record.cycle.maxAgeYears * 8));
}

function slotShiftYears(slotSeed: number, windowYears: bigint): bigint {
  const shiftWord = streamOf(slotSeed, 0x73686674, 0) >>> 0;
  return BigInt(shiftWord) % windowYears;
}

function mortalityAtAge(record: MindRecord, ageYears: number): number {
  const table = record.cycle.yearlyMortality;
  if (table.length === 0) return 1;
  return table[Math.min(Math.max(0, ageYears), table.length - 1)]!;
}

type LifeWindow = { spans: SlotLifeSpan[]; drawsUsed: number };
const heldWindows = new WeakMap<MindRecord, Map<string, LifeWindow>>();

export function drawLifeWindow(
  regionSeed: number,
  regionAddress: string,
  record: MindRecord,
  groupIndex: number,
  slotIndex: number,
  windowNumber: bigint,
): { spans: SlotLifeSpan[]; drawsUsed: number } {
  let lifeWindowCache = heldWindows.get(record);
  if (!lifeWindowCache) heldWindows.set(record, lifeWindowCache = new Map());
  const winCacheKey = `${regionSeed >>> 0}|${regionAddress}|${groupIndex}|${slotIndex}|${windowNumber.toString()}`;
  const cachedWindow = lifeWindowCache.get(winCacheKey);
  if (cachedWindow) return cachedWindow;

  const winLen = lifeWindowYears(record);
  const winLenNum = Number(winLen);
  const slotSeed = slotSeedOf(regionSeed, record.id, groupIndex, slotIndex);
  const [winLow, winHigh] = words(windowNumber);
  const winBaseSeed = streamOf(streamOf(slotSeed, 0x77696e6c, winLow), 0x77696e68, winHigh);
  const firstYear = windowNumber * winLen - slotShiftYears(slotSeed, winLen);

  for (let attempt = 0; attempt < 64; attempt++) {
    const attemptSeed = streamOf(winBaseSeed, 0x64726177, attempt);
    const spans: SlotLifeSpan[] = [];
    let bornOffset = 0;
    let endedOnBoundary = false;

    for (let y = 0; y < winLenNum; y++) {
      const chance = (streamOf(attemptSeed, 0x79656172, y) >>> 0) / 4294967296;
      const risk = mortalityAtAge(record, y - bornOffset);
      endedOnBoundary = chance < risk;
      if (endedOnBoundary) {
        const bornYear = firstYear + BigInt(bornOffset);
        const diedYear = firstYear + BigInt(y);
        spans.push({
          id: makeBeingId(regionAddress, record.id, groupIndex, slotIndex, bornYear),
          bornYear,
          diedYear,
        });
        bornOffset = y + 1;
      }
    }

    if (endedOnBoundary) {
      const out = { spans, drawsUsed: attempt + 1 };
      if (lifeWindowCache.size >= 4096) lifeWindowCache.clear();
      lifeWindowCache.set(winCacheKey, out);
      return out;
    }
    if (attempt === 63) {
      const bornYear = firstYear + BigInt(bornOffset);
      const diedYear = firstYear + BigInt(winLenNum - 1);
      spans.push({
        id: makeBeingId(regionAddress, record.id, groupIndex, slotIndex, bornYear),
        bornYear,
        diedYear,
      });
      const out = { spans, drawsUsed: 64 };
      if (lifeWindowCache.size >= 4096) lifeWindowCache.clear();
      lifeWindowCache.set(winCacheKey, out);
      return out;
    }
  }
  return broken('the last draw of a window of lives gives its lives');
}

export function lifeInSlotAtYear(
  regionSeed: number,
  regionAddress: string,
  record: MindRecord,
  groupIndex: number,
  slotIndex: number,
  year: bigint,
): { span: SlotLifeSpan; drawsUsed: number } {
  const winLen = lifeWindowYears(record);
  const slotSeed = slotSeedOf(regionSeed, record.id, groupIndex, slotIndex);
  const shift = slotShiftYears(slotSeed, winLen);
  const windowNumber = floorDiv(year + shift, winLen);
  const { spans, drawsUsed } = drawLifeWindow(regionSeed, regionAddress, record, groupIndex, slotIndex, windowNumber);
  const found = spans.find(item => item.bornYear <= year && year <= item.diedYear);
  if (!found) {
    return broken(`somebody holds every place in year ${year}`);
  }
  return { span: found, drawsUsed };
}

export function isFemaleBeing(regionSeed: number, record: MindRecord, id: BeingId): boolean {
  const slotSeed = slotSeedOf(regionSeed, record.id, id.groupIndex, id.slotIndex);
  const [bornLow, bornHigh] = words(id.bornYear);
  const word = streamOf(streamOf(slotSeed, 0x66656d6c, bornLow), 0x66656d68, bornHigh);
  return ((word >>> 0) / 4294967296) < record.bonds.femaleShare;
}

// source: von Bertalanffy exponential approach L(t) = L_inf - (L_inf - L_0) * exp(-t / tau) (OLD-exact-minds plan.rs)
export function shoulderHeightAtAgeM(record: MindRecord, ageYears: number): number {
  const clampedAge = Math.max(0, ageYears);
  const newbornM = record.body.shoulderM * record.body.newbornShare;
  const tau = Math.max(0.05, record.body.growthYears);
  return record.body.shoulderM - (record.body.shoulderM - newbornM) * exp(-clampedAge / tau);
}

export function massAtAgeKg(record: MindRecord, ageYears: number): number {
  const ratio = shoulderHeightAtAgeM(record, ageYears) / Math.max(1e-6, record.body.shoulderM);
  return record.body.massKg * ratio * ratio * ratio;
}
