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
