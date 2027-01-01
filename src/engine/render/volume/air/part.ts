import { parsecM } from '../../../../core/physics/constants';
import { interpolateAt } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/math/vec';
import { rest } from '../../../../core/memory/rested';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { FlatSpace } from '../../debug-picture/scene';
import type { FlatFrame, Host } from '../../frame/hosts';
import { skyBandsUm } from '../../light/sky/bands';
import type { Channels } from '../../picture/bands';
import type { Clouded, LightScene, BodyShaderPart } from '../../picture/contract';
import type { VolumeBlock } from '../../picture/volume-store';
import { cloudBlock, cloudModules, steamModules } from '../clouds/block';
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
  readonly toBall?: Vector3;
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

function giveLight(held: ReturnType<typeof keptClouds>, { scene }: FlatFrame, picture: LightScene, channels: Channels, seen: (steam: boolean) => void): Answer<void> {
  let bands: VolumeBlock | undefined;
  for (const [frame, space] of scene.spaces.entries()) {
    const columns = (space as Partial<AirSpace>).airColumns;
    if (!columns) continue;
    const unitM = space.frame.unitPc * parsecM;
    for (const { address, key, east, up, radiusM, outerKm, toBall = [1, 1, 1] } of columns) {
      const block = scene.volumes.get(key);
      if (!block) { picture.comesLate(airPart.hookId, { address, what: 'solved air', waitsFor: [key] }); continue; }
      const radius = (radiusM + outerKm * 1e3) / Math.min(...toBall) / unitM;
      bands ??= cameraBands(channels);
      const seenBands: VolumeBlock = { ...bands, key: bands.key + '/' + toBall.join(','), data: Float32Array.of(...bands.data, ...toBall, 0) };
      const clouds = held.of(space, address);
      if (!clouds.ok) return clouds;
      const detail = clouds.value;
      if (detail) seen(detail.steam);
      picture.add({
        kind: 'custom-volume', address, frame, emitterId: 0, hookId: airPart.hookId, unitM,
        least: [-radius, -radius, -radius], edge: 2 * radius,
        params: [...east, outerKm], more: [...up, detail?.count ?? 0], blocks: detail ? [block, seenBands, detail.block] : [block, seenBands],
      });
    }
  }
  return succeeded(undefined);
}

export function airHost(): Host<FlatFrame> {
  const held = keptClouds();
  let clouded: Clouded = 'cloudless';
  return {
    name: 'volume', needs: ['scene'], volumeShaderParts: () => [airPart], clouded: () => clouded,
    expects: ({ air: thin, planet }) => !!thin || !!planet && !planet.giant && planet.pressure > 0,
    giveLight: (frame, picture, channels) => {
      held.begin();
      return giveLight(held, frame, picture, channels, steam => { if (clouded !== 'clouded') clouded = steam ? 'steamy' : 'clouded'; });
    },
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null,
  };
}
