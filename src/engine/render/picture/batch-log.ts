import type { TileArea } from './work-bounds';

// source: radiance.wgsl LEAST_FIXED, where the rays of a wider lattice stand in their blocks
const LEAST_FIXED_PX = 4;

export interface BatchPlace { readonly firstTile: number; readonly tileBatch: number; readonly stride: number }
export interface BatchStores { readonly table: number; readonly volumes: string; readonly unsound: readonly string[] }
interface Logged { readonly frame: number; readonly chunks: readonly BatchPlace[]; readonly tileAt: (place: number) => number; readonly stores: BatchStores }

// source: OURS, a sweep of sixteen takes some fifty frames beside a giant, and the count of its lost rays comes a few frames later
const FRAMES_KEPT = 256;
const MOST_SAID = 2;

export const tileOrder = (tiles: number, spread: number, tilesX: number, area?: TileArea) => (place: number): number => {
  const slot = place * spread % tiles;
  return area ? (area.top + Math.floor(slot / area.wide)) * tilesX + area.left + slot % area.wide : slot;
};

const meets = ({ stride }: BatchPlace, x: number, y: number) => {
  const first = stride > LEAST_FIXED_PX ? LEAST_FIXED_PX : 0;
  return stride <= LEAST_FIXED_PX || x % stride === first && y % stride === first;
};

export class BatchLog {
  private readonly kept: Logged[] = [];
  private frame = 0;

  add(chunks: readonly BatchPlace[], tileAt: (place: number) => number, stores: BatchStores): void {
    this.frame++;
    if (!chunks.length) return;
    this.kept.push({ frame: this.frame, chunks, tileAt, stores });
    if (this.kept.length > FRAMES_KEPT) this.kept.shift();
  }

  of(x: number, y: number, tile: number): string {
    const said: string[] = [];
    for (const { frame, chunks, tileAt, stores } of [...this.kept].reverse()) for (const chunk of chunks) {
      if (said.length >= MOST_SAID || !meets(chunk, x, y)) continue;
      const { firstTile: from, tileBatch: count, stride } = chunk;
      if (!Array.from({ length: count }, (_, k) => tileAt(from + k)).includes(tile)) continue;
      said.push(`places ${from} to ${from + count - 1}, stride ${stride}, ${this.frame - frame} frames ago, table ${stores.table}, volumes ${stores.volumes}${stores.unsound.length ? ', no number in ' + stores.unsound.join(' and ') : ''}`);
    }
    return said.join('; before it ');
  }
}

export const wholeNumbers = (values: ArrayLike<number>): boolean => {
  for (let i = 0; i < values.length; i++) if (!Number.isFinite(values[i]!)) return false;
  return true;
};

interface Given { readonly address: string }
export const unsoundOf = ({ volumes, framePoints }: {
  readonly volumes: readonly (Given & { readonly params?: readonly number[]; readonly more?: readonly number[] })[];
  readonly framePoints: readonly (Given & { readonly powerW: readonly number[] })[];
}): string[] => [
  ...volumes.filter(({ params = [], more = [] }) => !wholeNumbers(params) || !wholeNumbers(more)),
  ...framePoints.filter(({ powerW }) => !wholeNumbers(powerW)),
].map(({ address }) => address);
