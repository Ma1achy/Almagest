import { placeVolumeOffsets, type VolumeBoundRecord } from '../march/layout';
import { packSkyVolumeBound, type CloudSkyBoundInput } from './pack';
import { PAGE_WORDS } from './page-blocks';

export interface RawPages {
  readonly pages: readonly { firstWord: number; firstSpan: number }[];
  readonly firstDepth: number;
  readonly depthOffsets: readonly number[];
}

export function reserveSky(input: CloudSkyBoundInput, spans: (size: number) => number) {
  const { sheets, vols = [] } = input.sky;
  let cursor = 0;
  const take = (words: number) => {
    const first = cursor;
    cursor += words;
    return first;
  };
  const pages = sheets.map(({ size }) => ({ firstWord: take(size * size * PAGE_WORDS), firstSpan: take(spans(size)) }));
  const firstDepth = cursor;
  const depthOffsets = vols.map(({ nx, nz }) => 2 * (take(nx * nx * nz / 2) - firstDepth));
  const layout = { pages, firstDepth, depthOffsets };
  const packed = packSkyVolumeBound(input, layout);
  const [config, , billows, voxels, fields] = packed.extras as readonly Float32Array[];
  const header = take(config!.length);
  const parts = [billows!, voxels!, fields!].map(data => ({ data, firstWord: take(data.length) }));
  placeVolumeOffsets(packed, [0, 0, ...parts.map(part => part.firstWord)], config!);
  const record: VolumeBoundRecord = { ...packed, extras: [config!] };
  return { layout, record, parts, header, words: cursor };
}
export type ReservedSky = ReturnType<typeof reserveSky>;
