import { WITH_ROOM } from '../../memory/room';

export function keptPlaces<T>(items: readonly T[], before: (item: T) => number | undefined): T[] {
  const placed: T[] = new Array(items.length), rest: T[] = [], taken = new Uint8Array(items.length);
  for (const item of items) {
    const place = before(item);
    if (place === undefined || place < 0 || place >= items.length || taken[place]) { rest.push(item); continue; }
    placed[place] = item;
    taken[place] = 1;
  }
  let next = 0;
  for (let i = 0; i < items.length; i++) if (!taken[i]) placed[i] = rest[next++]!;
  return placed;
}

// source: OURS, measured on an M3 in Chrome: a megabyte takes the page's thread some 3 ms
export const ROWS_A_FRAME_BYTES = 3 << 20;

// source: OURS, measured on jumps between made-up worlds of 330 to 2,500 pages: the pages beside a new one change with it, more than three tenths of the bytes in no frame but those of the open test
const PAGES_SHARE = .7;

export class RowRoom {
  constructor(public leftBytes = Infinity) {}
  next() { return new RowRoom(PAGES_SHARE * ROWS_A_FRAME_BYTES + Math.min(0, this.leftBytes)); }
  take(bytes: number) {
    if (this.leftBytes < bytes) return false;
    this.leftBytes -= bytes;
    return true;
  }
}

export class FreePlaces<K> {
  private held = new Map<K, number>();
  private last = new Map<K, number>();
  private free: number[] = [];
  end = 0;

  begin() {
    [this.last, this.held] = [this.held, this.last];
    this.held.clear();
  }

  keep(key: K) {
    const place = this.last.get(key);
    if (place === undefined) return this.held.get(key);
    this.last.delete(key);
    this.held.set(key, place);
    return place;
  }

  release() {
    for (const place of this.last.values()) this.free.push(place);
    this.last.clear();
    this.free.sort((a, b) => b - a);
    while (this.free.length && this.free[0] === this.end - 1) { this.free.shift(); this.end--; }
  }

  take(key: K) {
    const place = this.free.pop() ?? this.end++;
    this.held.set(key, place);
    return place;
  }
}

interface Run { first: number; room: number }

export class RunPlaces {
  private runs = new Map<string, Run>();

  lay(needs: ReadonlyMap<string, number>) {
    for (const [key, { room }] of this.runs) if ((needs.get(key) ?? 0) > room || !needs.has(key)) this.runs.delete(key);
    let sum = 0;
    for (const count of needs.values()) sum += Math.ceil(WITH_ROOM * count);
    if (this.end > 2 * sum) this.runs.clear();
    for (const [key, count] of needs) if (!this.runs.has(key)) this.runs.set(key, this.found(Math.ceil(WITH_ROOM * count)));
    return this.runs as ReadonlyMap<string, Readonly<Run>>;
  }

  private found(room: number): Run {
    let first = 0;
    for (const run of [...this.runs.values()].sort((a, b) => a.first - b.first)) {
      if (run.first - first >= room) break;
      first = run.first + run.room;
    }
    return { first, room };
  }

  private get end() {
    let end = 0;
    for (const { first, room } of this.runs.values()) end = Math.max(end, first + room);
    return end;
  }
}
