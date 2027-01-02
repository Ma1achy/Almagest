import { parsecM } from '../../../../core/physics/constants';
import { interpolateAt } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/math/vec';
import { rest } from '../../../../core/memory/rested';
import { succeeded } from '../../../../core/result';
import type { UnitInterval } from '../../../../core/units';
import type { Answer } from '../../../../universe/address/faces';
import type { FlatSpace } from '../../debug-picture/scene';
import type { FlatFrame, Host } from '../../frame/hosts';
import { skyBandsUm, starKelvin, starShares } from '../../light/sky/bands';
import type { Channels } from '../../picture/bands';
import type { Clouded, LightScene, BodyShaderPart } from '../../picture/contract';
import type { LitBody } from '../../picture/lit-bodies';
import type { VolumeBlock } from '../../picture/volume-store';
import { cloudBlock, cloudModules, steamModules } from '../clouds/block';
import { flamesIn, liveRows } from '../clouds/live';
import type { VolumeBoundRecord, VolumeSpace } from '../march/layout';
import { starLight, starRadiance } from './record';
import { airLaws, airModules } from './laws';
import part from './part.wgsl?raw';

export interface AirColumnBlock {
  readonly address: string;
  readonly key: string;
  readonly east: Vector3;
  readonly up: Vector3;
  readonly radiusM: number;
  readonly outerKm: number;
  readonly toBall?: Vector3;
  readonly shown?: UnitInterval;
}

export interface AirSpace extends FlatSpace {
  readonly airColumns: AirColumnBlock[];
}

// source: OURS, the rows of what the picture asks of an air: its light in three colours, what it lets through in them, the share of it and of its clouds that has come, and the stretch in which its world is a ball
const ROWS = { light: 0, through: 3, shown: 6, toBall: 7 } as const, ROW = skyBandsUm.length, ALL_ROWS = 8;
const ROUND: Vector3 = [1, 1, 1];
const text = Object.entries(ROWS).map(([name, row]) => `const AIR_ROW_${name.toUpperCase()}: u32 = ${row}u;\n`).join('') + part;

const air = { space: 'body', hookId: 2, spanFn: 'airSpan', goFn: 'airGo', beginFn: 'airBegin', readingFn: 'airReading' } as const;
export const airPart = { ...air, id: 'air', modules: [...airLaws, ...cloudModules, text],
  steamy: { ...air, id: 'air with steam', modules: [...airLaws, ...steamModules, text] },
  cloudless: { ...air, id: 'air without clouds', modules: [...airModules, text] } } satisfies BodyShaderPart;

// source: OURS, a band as wide as a colour of the eye is read at so many places
const PLACES = 5;

export function cameraBands({ windows }: Channels, shown: UnitInterval, kelvin: number, toBall: Vector3 = ROUND, cloudsShown: UnitInterval = 1, cloudsTurned: UnitInterval = 1): VolumeBlock {
  const data = new Float32Array(ALL_ROWS * ROW);
  data.set([shown, cloudsShown, cloudsTurned], ROWS.shown * ROW);
  data.set(toBall, ROWS.toBall * ROW);
  for (const { channel, band, weight } of windows) {
    const partUm = (band.umHi - band.umLo) / PLACES;
    for (let place = 0; place < PLACES; place++) {
      const um = band.umLo + (place + 0.5) * partUm, light = starShares(um, kelvin), at = channel * ROW;
      for (let b = 0; b < skyBandsUm.length; b++) {
        data[ROWS.light * ROW + at + b]! += weight * partUm * light[b]!;
        data[ROWS.through * ROW + at + b]! += weight * partUm * interpolateAt(skyBandsUm, skyBandsUm.map((_, k) => Number(k === b)), um);
      }
    }
  }
  return { key: 'air-bands/' + data.join(','), revision: 0, data };
}

// source: OURS, room for eight fires, so that the block keeps its place when one is lit
const LIVE_VEC4S = 25;
type Detail = Extract<ReturnType<typeof cloudBlock>, { ok: true }>['value'];
// source: ESTIMATE, the clouds of a few worlds that the eye has turned from
const MOST_RESTED = 4;
interface KeptClouds { readonly records: readonly VolumeBoundRecord[]; readonly detail: Detail; used: boolean }

export function keptClouds() {
  const kept = new Map<string, KeptClouds>();
  let revision = 0;
  return {
    begin() {
      rest(kept, { most: MOST_RESTED });
    },
    has: (address: string) => kept.has(address),
    of(space: FlatSpace, address: string): Answer<Detail> {
      const records = (space as Partial<VolumeSpace>).volumes ?? [], before = kept.get(address);
      if (before && before.records.length === records.length && records.every((record, i) => record === before.records[i])) {
        before.used = true;
        return succeeded(before.detail);
      }
      const made = cloudBlock(space, address, ++revision);
      if (!made.ok) return made;
      // source: OURS, smoke that moves is made again as it goes on, and the rays that look at it forget soon by themselves: only clouds that stand, or smoke that comes or goes, ask for the place of the air anew
      const standing = records.filter(({ live }) => !live), moves = standing.length < records.length, was = before?.records.filter(({ live }) => !live) ?? [];
      const goesOn = before?.records.length === records.length && was.length === standing.length && standing.every((record, i) => record === was[i]);
      const steady = moves ? goesOn ? before.detail?.block.steady : 'moves since ' + revision : undefined;
      const detail = made.value && { ...made.value, block: { ...made.value.block, steady } };
      kept.set(address, { records: [...records], detail, used: true });
      return succeeded(detail);
    },
  };
}

// source: OURS, an air that passes in is laid anew so many times on the way, and whole at its end
const SHOWN_STEPS = 8;
const marks = new WeakMap<object, number>();
let marked = 0;
function markOf(record: VolumeBoundRecord): number {
  const known = marks.get(record) ?? ++marked;
  marks.set(record, known);
  return known;
}

const airs = ({ scene }: FlatFrame): readonly LitBody[] => scene.spaces.flatMap(space => {
  const { airColumns = [], volumes = [], cloudsTurned = 1 } = space as Partial<AirSpace & VolumeSpace>;
  const clouds = volumes.length + '/' + volumes.filter(({ live }) => !live).map(markOf).join(',') + '/' + Math.floor(SHOWN_STEPS * cloudsTurned);
  return airColumns.map(({ address, shown = 1 }) => ({ hookId: airPart.hookId, address, turn: Math.floor(SHOWN_STEPS * shown) + '/' + clouds }));
});

interface Lives { readonly rows: Map<string, { readonly data: Float32Array; readonly revision: number }>; revision: number }
function liveBlock(lives: Lives, address: string, data: Float32Array): VolumeBlock {
  let held = lives.rows.get(address);
  if (!held || held.data.length !== data.length || held.data.some((x, i) => x !== data[i])) lives.rows.set(address, held = { data, revision: ++lives.revision });
  // source: clouds/live.ts liveRows, its length tells how many clouds move and its first number how many flames burn
  return { key: 'clouds/live/' + address, steady: data.length + '/' + data[0], room: Math.max(LIVE_VEC4S, data.length / 4), ...held };
}

function giveLight(held: ReturnType<typeof keptClouds>, lives: Lives, { scene, reading }: FlatFrame, picture: LightScene, channels: Channels, seen: (steam: boolean) => void): Answer<void> {
  for (const [frame, space] of scene.spaces.entries()) {
    const columns = (space as Partial<AirSpace>).airColumns;
    if (!columns) continue;
    const unitM = space.frame.unitPc * parsecM;
    for (const { address, key, east, up, radiusM, outerKm, toBall = ROUND, shown = 1 } of columns) {
      const block = scene.volumes.get(key);
      if (!block) { picture.comesLate(airPart.hookId, { address, what: 'solved air', waitsFor: [key] }); continue; }
      const radius = (radiusM + outerKm * 1e3) / Math.min(...toBall) / unitM;
      const seenBands = cameraBands(channels, shown, starKelvin(starLight(block.data)), toBall, picture.cloudsShown?.(frame), (space as Partial<VolumeSpace>).cloudsTurned);
      const disc = starRadiance(block.data);
      for (const channel of [0, 1, 2]) picture.brightestWm2Sr = Math.max(picture.brightestWm2Sr, disc.reduce((sum, x, band) => sum + x * seenBands.data[(ROWS.light + channel) * ROW + band]!, 0));
      const clouds = held.of(space, address);
      if (!clouds.ok) return clouds;
      const detail = clouds.value;
      if (detail) seen(detail.steam);
      picture.add({
        kind: 'custom-volume', address, frame, emitterId: 0, hookId: airPart.hookId, unitM,
        least: [-radius, -radius, -radius], edge: 2 * radius,
        params: [...east, outerKm], more: [...up, detail?.count ?? 0], blocks: detail ? [block, seenBands, detail.block, liveBlock(lives, address, liveRows(flamesIn(scene.spaces, space.frame), detail.live ? reading?.eye.time : undefined, { east, up, radiusM, toBall }, detail.live))] : [block, seenBands],
      });
    }
  }
  return succeeded(undefined);
}

export function airHost(): Host<FlatFrame> {
  const held = keptClouds();
  const lives: Lives = { rows: new Map(), revision: 0 };
  let clouded: Clouded = 'cloudless';
  return {
    name: 'volume', needs: ['scene', 'reading'], volumeShaderParts: () => [airPart], wouldLight: airs, clouded: () => clouded,
    expects: ({ air: thin, planet }) => !!thin || !!planet && !planet.giant && planet.pressure > 0,
    giveLight: (frame, picture, channels) => {
      held.begin();
      for (const address of lives.rows.keys()) if (!held.has(address)) lives.rows.delete(address);
      return giveLight(held, lives, frame, picture, channels, steam => { if (clouded !== 'clouded') clouded = steam ? 'steamy' : 'clouded'; });
    },
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null,
  };
}
