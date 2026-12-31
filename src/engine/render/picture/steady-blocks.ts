import type { VolumeBlock } from './volume-store';

export function steadyBlocks(): (key: string, data: Float32Array) => VolumeBlock {
  const told = new Map<string, VolumeBlock>();
  let revision = 0;
  return (key, data) => {
    const last = told.get(key);
    if (last && last.data.length === data.length && last.data.every((x, i) => Object.is(x, data[i]))) return last;
    const block = { key, revision: ++revision, data };
    told.set(key, block);
    return block;
  };
}

const NOTHING = new Float32Array(4);
// source: FNV-1a (Fowler, Noll and Vo)
export function contentMark(blocks: readonly (VolumeBlock | undefined)[]): VolumeBlock {
  let hash = 0x811c9dc5;
  for (const block of blocks) for (const c of block?.key ?? '-') hash = Math.imul(hash ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return { key: 'content/' + hash, revision: 1, data: NOTHING };
}
