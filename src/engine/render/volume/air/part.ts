import { parsecM } from '../../../../core/physics/constants';
import { interpolateAt } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { FlatSpace } from '../../debug-picture/scene';
import type { FlatFrame, Host } from '../../frame/hosts';
import { skyBandsUm } from '../../light/sky/bands';
import type { Channels } from '../../picture/bands';
import type { Clouded, LightScene, BodyShaderPart } from '../../picture/contract';
import type { VolumeBlock } from '../../picture/volume-store';
import { cloudBlock, cloudModules, steamModules } from '../clouds/block';
import { flamesIn, liveRows } from '../clouds/live';
import type { VolumeBoundRecord, VolumeSpace } from '../march/layout';
import { airLaws, airModules } from './laws';
import part from './part.wgsl?raw';

export interface AirColumnBlock {
  readonly address: string;
  readonly key: string;
  readonly east: Vector3;
  readonly up: Vector3;
  readonly radiusM: number;
  readonly outerKm: number;
}

export interface AirSpace extends FlatSpace {
  readonly airColumns: AirColumnBlock[];
}

const air = { space: 'body', hookId: 2, spanFn: 'airSpan', goFn: 'airGo', beginFn: 'airBegin', readingFn: 'airReading' } as const;
export const airPart = { ...air, id: 'air', modules: [...airLaws, ...cloudModules, part],
  steamy: { ...air, id: 'air with steam', modules: [...airLaws, ...steamModules, part] },
  cloudless: { ...air, id: 'air without clouds', modules: [...airModules, part] } } satisfies BodyShaderPart;

function cameraBands({ windows }: Channels): VolumeBlock {
  const data = new Float32Array(3 * skyBandsUm.length);
  for (const { channel, band, weight } of windows) {
    const um = Math.sqrt(band.umLo * band.umHi);
    const widthUm = weight * (band.umHi - band.umLo);
    for (let b = 0; b < skyBandsUm.length; b++) {
      const at = channel * skyBandsUm.length + b;
      const basis = skyBandsUm.map((_, k) => Number(k === b));
      data[at] = data[at]! + widthUm * interpolateAt(skyBandsUm, basis, um);
    }
  }
  return { key: 'air-bands/' + data.join(','), revision: 0, data };
}

// source: OURS, room for eight fires, so that the block keeps its place when one is lit
const LIVE_VEC4S = 25;
type Detail = Extract<ReturnType<typeof cloudBlock>, { ok: true }>['value'];
interface KeptClouds { readonly records: readonly VolumeBoundRecord[]; readonly detail: Detail; used: boolean }

export function keptClouds() {
  const kept = new Map<string, KeptClouds>();
  let revision = 0;
  return {
    begin() {
      for (const [address, clouds] of kept) {
        if (!clouds.used) kept.delete(address);
        clouds.used = false;
      }
    },
    has: (address: string) => kept.has(address),
    of(space: FlatSpace, address: string): Answer<Detail> {
      const records = (space as Partial<VolumeSpace>).volumes ?? [], before = kept.get(address);
      if (before && before.records.length === records.length && records.every((record, i) => record === before.records[i])) {
        before.used = true;
        return succeeded(before.detail);
      }
      const made = cloudBlock(space, address, ++revision);
      if (made.ok) kept.set(address, { records: [...records], detail: made.value, used: true });
      return made;
    },
  };
}

interface Lives { readonly rows: Map<string, { readonly data: Float32Array; readonly revision: number }>; revision: number }
function liveBlock(lives: Lives, address: string, data: Float32Array): VolumeBlock {
  let held = lives.rows.get(address);
  if (!held || held.data.length !== data.length || held.data.some((x, i) => x !== data[i])) lives.rows.set(address, held = { data, revision: ++lives.revision });
  return { key: 'clouds/live/' + address, room: Math.max(LIVE_VEC4S, data.length / 4), ...held };
}

function giveLight(held: ReturnType<typeof keptClouds>, lives: Lives, { scene, reading }: FlatFrame, picture: LightScene, channels: Channels, seen: (steam: boolean) => void): Answer<void> {
  let bands: VolumeBlock | undefined;
  for (const [frame, space] of scene.spaces.entries()) {
    const columns = (space as Partial<AirSpace>).airColumns;
    if (!columns) continue;
    const unitM = space.frame.unitPc * parsecM;
    for (const { address, key, east, up, radiusM, outerKm } of columns) {
      const block = scene.volumes.get(key);
      if (!block) return failed({ kind: 'part-not-in-yet', what: 'Solved air at ' + address });
      const radius = (radiusM + outerKm * 1e3) / unitM;
      bands ??= cameraBands(channels);
      const clouds = held.of(space, address);
      if (!clouds.ok) return clouds;
      const detail = clouds.value;
      if (detail) seen(detail.steam);
      picture.add({
        kind: 'custom-volume', address, frame, emitterId: 0, hookId: airPart.hookId, unitM,
        least: [-radius, -radius, -radius], edge: 2 * radius,
        params: [...east, outerKm], more: [...up, detail?.count ?? 0], blocks: detail ? [block, bands, detail.block, liveBlock(lives, address, liveRows(flamesIn(scene.spaces, space.frame), detail.live ? reading?.eye.time : undefined, { east, up, radiusM }, detail.live))] : [block, bands],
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
    name: 'volume', needs: ['scene', 'reading'], volumeShaderParts: () => [airPart], clouded: () => clouded,
    expects: ({ air: thin, planet }) => !!thin || !!planet && !planet.giant && planet.pressure > 0,
    giveLight: (frame, picture, channels) => {
      held.begin();
      for (const address of lives.rows.keys()) if (!held.has(address)) lives.rows.delete(address);
      return giveLight(held, lives, frame, picture, channels, steam => { if (clouded !== 'clouded') clouded = steam ? 'steamy' : 'clouded'; });
    },
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null,
  };
}
