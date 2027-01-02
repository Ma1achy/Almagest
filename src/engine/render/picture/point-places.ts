import { Ranges } from '../volume/tree/ranges';
import type { RowEdits, RowRun } from './contract';
import type { VolumeWrite } from './volume-store';

const VEC4_FLOATS = 4;
// source: OURS, a list that grows keeps its place for a while
const SPARE = 1.25;
// source: OURS, sixteen kilobytes that stay are sent along sooner than one more piece
const GAP_VEC4S = 1024;

export interface PointList { readonly key: string; readonly id: object; readonly parts: readonly Float32Array[]; readonly grows?: boolean; readonly edits?: RowEdits }
export interface Piece extends VolumeWrite { readonly aside: boolean }
export interface PlaceCopy { readonly from: number; readonly to: number; readonly vec4s: number }

interface Placed { readonly first: number; readonly room: number; readonly id: object; floats: number; turn: number }

const floatsOf = ({ parts }: PointList) => parts.reduce((sum, { length }) => sum + length, 0);
const vec4sOf = (list: PointList) => Math.ceil(floatsOf(list) / VEC4_FLOATS);

function within(parts: readonly Float32Array[], from: number, floats: number): VolumeWrite[] {
  const out: VolumeWrite[] = [];
  let start = 0;
  for (const part of parts) {
    const a = Math.max(from, start), b = Math.min(from + floats, start + part.length);
    if (b > a) out.push({ vec4: a / VEC4_FLOATS, data: part.subarray(a - start, b - start) });
    start += part.length;
  }
  return out;
}

function joined(runs: readonly RowRun[]): RowRun[] {
  const out: { first: number; count: number }[] = [];
  for (const { first, count } of [...runs].sort((a, b) => a.first - b.first)) {
    const last = out.at(-1);
    if (last && first <= last.first + last.count + GAP_VEC4S) last.count = Math.max(last.count, first + count - last.first);
    else out.push({ first, count });
  }
  return out;
}

function changes({ id, floats, turn }: Placed, list: PointList): VolumeWrite[] | undefined {
  const { edits } = list, now = floatsOf(list);
  if (id !== list.id) return undefined;
  if (!edits) return now >= floats ? within(list.parts, floats, now - floats) : undefined;
  if (turn < edits.since) return undefined;
  return joined(edits.runs.filter(run => run.turn > turn)).flatMap(({ first, count }) =>
    within(list.parts, VEC4_FLOATS * first, Math.min(VEC4_FLOATS * count, now - VEC4_FLOATS * first)).map(({ vec4, data }) => ({ vec4, data: data.slice() })));
}

export class PointPlaces {
  private ranges = new Ranges();
  private held = new Map<string, Placed>();
  private leaving: { first: number; room: number }[] = [];
  private queue: Piece[] = [];
  private aside: PlaceCopy[] = [];
  private asideVec4s = 0;
  private begun = false;
  private moved?: readonly PlaceCopy[];

  constructor(private least: number) {}

  get vec4s(): number { return Math.max(this.least, this.ranges.end); }
  get waits(): boolean { return this.queue.length > 0; }

  arrange(lists: readonly PointList[], ownVec4s: number, limitVec4s = Infinity): readonly number[] | undefined {
    const known = lists.map(list => {
      const held = this.held.get(list.key);
      return { list, held, news: held && changes(held, list) };
    });
    const outgrown = !this.begun || ownVec4s > this.least || known.some(({ list, held, news }) => news && vec4sOf(list) > held!.room);
    this.begun = true;
    while (ownVec4s > this.least) this.least *= 2;
    const next = outgrown ? undefined : this.beside(known, limitVec4s);
    return next ?? this.anew(known, limitVec4s);
  }

  private hold(list: PointList, first: number, room: number): number {
    this.held.set(list.key, { first, room, id: list.id, floats: floatsOf(list), turn: list.edits?.turn ?? 0 });
    return first;
  }

  private send(pieces: readonly VolumeWrite[], first: number, aside: boolean): void {
    for (const { vec4, data } of pieces) if (data.length) this.queue.push({ vec4: first + vec4, data, aside });
  }

  private beside(known: readonly { list: PointList; held?: Placed; news?: VolumeWrite[] }[], limitVec4s: number): number[] | undefined {
    const fresh = known.filter(({ news }) => !news).map(({ list }) => ({ list, room: Math.ceil(vec4sOf(list) * (list.grows || list.edits ? SPARE : 1)) }));
    const taken: { list: PointList; first: number; room: number }[] = [];
    for (const { list, room } of fresh) {
      if (!this.ranges.fits(room, limitVec4s, this.least)) {
        for (const { first, room: n } of taken) this.ranges.give(first, n);
        return undefined;
      }
      taken.push({ list, room, first: this.ranges.take(room, this.least) });
    }
    const wanted = new Set(known.filter(({ news }) => news).map(({ list }) => list.key));
    for (const [key, { first, room }] of this.held) if (!wanted.has(key)) {
      this.leaving.push({ first, room });
      this.held.delete(key);
    }
    for (const { list, held, news } of known) if (news) {
      this.hold(list, held!.first, held!.room);
      this.send(news, held!.first, !!list.edits);
    }
    for (const { list, first, room } of taken) {
      this.hold(list, first, room);
      this.send(within(list.parts, 0, floatsOf(list)), first, false);
    }
    return known.map(({ list }) => this.held.get(list.key)!.first);
  }

  private anew(known: readonly { list: PointList; held?: Placed; news?: VolumeWrite[] }[], limitVec4s: number): number[] | undefined {
    const roomFor = (spare: number) => known.map(({ list }) => Math.ceil(vec4sOf(list) * (list.grows || list.edits ? spare : 1)));
    const fits = (rooms: readonly number[]) => this.least + rooms.reduce((sum, room) => sum + room, 0) <= limitVec4s;
    const rooms = [SPARE, 1].map(roomFor).find(fits);
    if (!rooms) return undefined;
    this.ranges = new Ranges();
    this.held = new Map();
    this.leaving = [];
    const moved: PlaceCopy[] = [];
    this.moved = moved;
    return known.map(({ list, held, news }, i) => {
      const first = this.hold(list, this.ranges.take(rooms[i]!, this.least), rooms[i]!);
      if (news && held!.floats) moved.push({ from: held!.first, to: first, vec4s: Math.min(vec4sOf(list), Math.ceil(held!.floats / VEC4_FLOATS)) });
      this.send(news ?? within(list.parts, 0, floatsOf(list)), first, false);
      return first;
    });
  }

  takeMoved(): readonly PlaceCopy[] | undefined {
    const { moved } = this;
    this.moved = undefined;
    return moved;
  }

  stage(mostBytes: number, separate = false): Piece[] {
    const out: Piece[] = [];
    let left = Math.floor(mostBytes / 16) * VEC4_FLOATS, done = 0;
    for (const piece of this.queue) {
      if (left <= 0) break;
      const data = piece.data.subarray(0, left), vec4s = Math.ceil(data.length / VEC4_FLOATS);
      left -= data.length;
      if (piece.aside && !separate) {
        this.aside.push({ from: this.asideVec4s, to: piece.vec4, vec4s });
        out.push({ vec4: this.asideVec4s, data, aside: true });
        this.asideVec4s += vec4s;
      } else out.push({ ...piece, data, aside: false });
      if (data.length < piece.data.length) {
        this.queue[done] = { ...piece, vec4: piece.vec4 + vec4s, data: piece.data.subarray(data.length) };
        break;
      }
      done++;
    }
    this.queue.splice(0, done);
    return out;
  }

  get asideNeeds(): number { return this.asideVec4s + this.queue.reduce((sum, { aside, data }) => sum + (aside ? Math.ceil(data.length / VEC4_FLOATS) : 0), 0); }

  settle(): readonly PlaceCopy[] {
    for (const { first, room } of this.leaving) this.ranges.give(first, room);
    const { aside } = this;
    this.leaving = [];
    this.aside = [];
    this.asideVec4s = 0;
    return aside;
  }
}
