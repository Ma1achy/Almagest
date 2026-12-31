import { parsecM } from '../../../../core/physics/constants';
import { interpolateAt } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { FlatSpace } from '../../debug-picture/scene';
import type { FlatFrame, Host } from '../../frame/hosts';
import { skyBandsUm } from '../../light/sky/bands';
import type { Channels } from '../../picture/bands';
import type { LightScene, BodyShaderPart } from '../../picture/contract';
import type { VolumeBlock } from '../../picture/volume-store';
import { cloudBlock, cloudModules } from '../clouds/block';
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

function giveLight(revision: number, { scene }: FlatFrame, picture: LightScene, channels: Channels, seen: () => void): Answer<void> {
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
      const clouds = cloudBlock(space, address, revision);
      if (!clouds.ok) return clouds;
      const detail = clouds.value;
      if (detail) seen();
      picture.add({
        kind: 'custom-volume', address, frame, emitterId: 0, hookId: airPart.hookId, unitM,
        least: [-radius, -radius, -radius], edge: 2 * radius,
        params: [...east, outerKm], more: [...up, detail?.count ?? 0], blocks: detail ? [block, bands, detail.block] : [block, bands],
      });
    }
  }
  return succeeded(undefined);
}

export function airHost(): Host<FlatFrame> {
  let revision = 0, clouded = false;
  return {
    name: 'volume', needs: ['scene'], volumeShaderParts: () => [airPart], clouded: () => clouded,
    giveLight: (frame, picture, channels) => giveLight(++revision, frame, picture, channels, () => { clouded = true; }),
    prepare: () => false, draw: () => false, destroy() {}, bytes: 0, chipMs: null,
  };
}
