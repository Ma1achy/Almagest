import { giveUp } from '../../../../core/memory/room';
import { MOST_A_PICTURE_BYTES, WITH_ROOM } from '../../memory/room';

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

// source: OURS, measured on jumps between made-up worlds of 330 to 2,500 pages and on an eye that turns about: the pages beside a new one change with it, by up to two fifths of the bytes
export const PAGES_SHARE = .6;

// source: OURS, 36 ms of an M3 at the same rate, a start for what a quick machine is seen to do
const MOST_ROWS_BYTES = 12 << 20;
const FRAME_MS = 1000 / 60;
// source: OURS, as a line that is shared is filled: up by little while there is time, down by half when a frame is late (Jacobson 1988)
const QUICK = .7, UP = 1.25, DOWN = .5;
// source: OURS, 3 ms a megabyte as above; a frame that is late anyway may spend a fifth of its time on rows
const MS_A_BYTE = 3 / (1 << 20), OF_LATE = 1 / 5;

const rowFactor = (frameMs = FRAME_MS) => frameMs > FRAME_MS ? DOWN : frameMs < QUICK * FRAME_MS ? UP : 1;
// source: MEASURED, low Earth on the built page (2 January 2027, 1cbbf2d8a8), pictures of .8 s let 2.9 pages in each, and 1,310 that were made waited up to 116 s: what a picture may send goes by the time it stands
export const lateRoomBytes = (stoodMs = 0, mostBytes = MOST_A_PICTURE_BYTES) => Math.min(mostBytes, Math.max(ROWS_A_FRAME_BYTES, stoodMs > FRAME_MS ? OF_LATE * stoodMs / MS_A_BYTE : 0));

// source: OURS, rows and all others share one bound; rows keep half of what the picture's time can send, so that ground still comes while others send much
const besideOthers = (boundBytes: number, othersBytes: number, lateBytes: number) => Math.max(lateBytes / 2, boundBytes - othersBytes);

export interface HeldRows {
  count: number;
  needBytes: number;
}

export interface RowWait extends Readonly<HeldRows> {
  readonly leftBytes: number;
  readonly wholeBytes: number;
  readonly roomBytes: number;
  readonly nowS: number;
}

export function roomForHeldRows(wait: RowWait, nowS: number, frameMs?: number, othersBytes?: number, freeBytes?: number) {
  const pictureMs = frameMs === undefined ? undefined : 1000 * Math.max(0, nowS - wait.nowS);
  const room = new RowRoom(wait.leftBytes, wait.wholeBytes, wait.roomBytes);
  return room.next(frameMs, othersBytes, freeBytes, pictureMs).leftBytes >= wait.needBytes;
}

// source: OURS, 9 MB: all rows of an answer are copied to their places in the frame that shows it, and stars, light and names wait behind them, so an answer stays this small until the chip has been timed with more
export const MOST_ROOM_FRAMES = 3;
// source: OURS, what the frames that went by since the last question could have sent and did not, less what still waits beside the tables, so that no more is chosen than goes to the chip meanwhile
export class FreeRows {
  private bytes = 0;
  frame(othersBytes: number, rowsBytes: number, waiting?: RowWait) {
    const owedBytes = Math.max(0, -(waiting?.leftBytes ?? 0)) / PAGES_SHARE;
    const limitBytes = MOST_ROOM_FRAMES * ROWS_A_FRAME_BYTES + owedBytes;
    this.bytes = Math.min(limitBytes, this.bytes + Math.max(0, ROWS_A_FRAME_BYTES - othersBytes - rowsBytes));
  }
  available(waitingBytes: number) { return Math.max(0, this.bytes - waitingBytes); }
  take(waitingBytes: number) {
    const free = this.available(waitingBytes);
    this.bytes = 0;
    return free;
  }
}

export class RowRoom {
  constructor(public leftBytes = Infinity, readonly wholeBytes = ROWS_A_FRAME_BYTES, private readonly roomBytes = PAGES_SHARE * wholeBytes) {}
  // source: MEASURED, Mars on the chip (1 January 2027), pictures that stood 1.2 to 2 s let in 1.6 pages each, for the page's own 25 to 41 ms were taken for the whole of them; what a picture can send goes by how long it stands
  next(frameMs?: number, othersBytes = 0, freeBytes = 0, pictureMs = frameMs, mostBytes?: number) {
    const used = this.roomBytes - this.leftBytes > this.wholeBytes / 3;
    const timing = rowFactor(frameMs), factor = timing === UP && !used ? 1 : timing;
    const stoodMs = Math.max(frameMs ?? 0, pictureMs ?? 0);
    const late = lateRoomBytes(stoodMs, mostBytes), whole = Math.max(late, Math.min(MOST_ROWS_BYTES, factor * this.wholeBytes));
    const room = PAGES_SHARE * Math.max(besideOthers(whole, othersBytes, late), freeBytes) + Math.min(0, this.leftBytes);
    return new RowRoom(room, whole, room);
  }
  // source: OURS, what has to come in this frame is owed by the next ones
  owe(bytes: number) { this.leftBytes -= bytes; }
  waiting(held: HeldRows, nowS: number): RowWait | undefined {
    if (held.count) return { ...held, nowS, leftBytes: this.leftBytes, wholeBytes: this.wholeBytes, roomBytes: this.roomBytes };
  }
  take(bytes: number) {
    if (this.leftBytes < bytes) return false;
    this.leftBytes -= bytes;
    return true;
  }
}

interface Place<K> { readonly key: K; readonly place: number; readonly owner: string; readonly bytes: 1; wanted: number }

export class FreePlaces<K> {
  private readonly all = new Map<K, Place<K>>();
  private free: number[] = [];
  // source: OURS, a page that is laid anew keeps its place, so that only what changed in it is sent
  private readonly owned = new Map<string, number>();
  private now = 0;
  most = Infinity;
  mostResting = Infinity;
  end = 0;

  get resting() { let count = 0; for (const { wanted } of this.all.values()) count += Number(wanted < this.now); return count; }
  begin() {
    this.now++;
    for (const place of this.owned.values()) this.free.push(place);
    this.owned.clear();
  }

  keep(key: K) {
    const held = this.all.get(key);
    if (held) held.wanted = this.now;
    return held?.place;
  }

  release(owners: ReadonlySet<string>, coming: number) {
    for (const one of this.all.values()) if (one.wanted < this.now && owners.has(one.owner)) {
      if (this.owned.has(one.owner)) this.letGo(one);
      else { this.all.delete(one.key); this.owned.set(one.owner, one.place); }
    }
    const resting = [...this.all.values()].filter(({ wanted }) => wanted < this.now);
    const short = Math.max(coming - this.owned.size - this.free.length - Math.max(0, this.most - this.end), resting.length - this.mostResting);
    if (short > 0) {
      const gone = giveUp(resting, short);
      for (const one of gone.ok ? gone.value : resting) this.letGo(one);
    }
    this.free.sort((a, b) => b - a);
    while (this.free.length && this.free[0] === this.end - 1) { this.free.shift(); this.end--; }
  }

  take(key: K, owner: string) {
    const own = this.owned.get(owner), place = own ?? this.free.pop() ?? this.end++;
    this.owned.delete(owner);
    this.all.set(key, { key, place, owner, bytes: 1, wanted: this.now });
    return place;
  }

  private letGo({ key, place }: Place<K>) {
    this.all.delete(key);
    this.free.push(place);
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
