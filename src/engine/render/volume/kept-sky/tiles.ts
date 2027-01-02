import { len, sub, type Vector3 } from '../../../../core/math/vec';
import { broken } from '../../../../core/result';
import { above, nameOf, SLOT_TEXELS, type SkyTile } from './faces';

export const ROWS_A_TILE = SLOT_TEXELS * SLOT_TEXELS, BYTES_A_TILE = 16 * ROWS_A_TILE;
// source: OURS, the six faces themselves, 28 000 rays for the whole sky
export const COARSEST_LEVEL = 0;
// source: a cube's faces, the slots below this belong to the coarsest tiles alone
export const COARSE_SLOTS = 6;
const HALF_A_PIXEL = 0.5;
// source: IEC 61966-2-1, half a step of eight bits is .4 % of a light near white and more below it
export const LEAST_APART = 1 / 256;

export interface KeptTile {
  readonly tile: SkyTile;
  readonly slot: number;
  readonly eye: Vector3;
  readonly version: number;
  readonly rounds: number;
  readonly cameS: number;
  used: number;
  // source: OURS, how far the light of this tile lies from that of every second texel of it, as a share
  apart?: number;
}

export function everyTile(level: number, shell = 0): readonly SkyTile[] {
  const across = 2 ** level;
  return Array.from({ length: 6 * across * across }, (_, i) => ({ shell, level, face: Math.floor(i / across / across), y: Math.floor(i / across) % across, x: i % across }));
}

// source: OURS, what stands at this distance shifts by half a pixel of the lens when the eye has gone so far aside
export const wayHeld = (nearest: number, focalPx: number): number => nearest * HALF_A_PIXEL / focalPx;

// source: OURS, every second level is made on the way to the finest, which adds a sixteenth of its rays and not a quarter
const LADDER = 3;
export const ladderTo = (level: number): readonly number[] =>
  [...new Set([COARSEST_LEVEL, ...Array.from({ length: LADDER }, (_, i) => Math.max(COARSEST_LEVEL, level - 2 * i))])].sort((a, b) => a - b);

export interface SkyWanted {
  readonly seen: readonly SkyTile[];
  readonly round: readonly SkyTile[];
  readonly level: number;
  readonly eye: Vector3;
  readonly held: number;
}

export const unique = (tiles: readonly SkyTile[]): readonly SkyTile[] => [...new Map(tiles.map(tile => [nameOf(tile), tile])).values()];

export class KeptTiles {
  private readonly tiles = new Map<string, KeptTile>();
  private free: number[] = [];
  private finer = 0;
  private version = 0;
  private clock = 0;

  constructor(readonly slots: number, private readonly passesInS: number) {
    if (slots < COARSE_SLOTS) broken('a kept sky needs room for its coarsest tiles');
    this.dropFiner(slots - COARSE_SLOTS);
  }

  get count(): number { return this.tiles.size; }
  get(tile: SkyTile): KeptTile | undefined { return this.tiles.get(nameOf(tile)); }
  get all(): readonly KeptTile[] { return [...this.tiles.values()]; }

  // source: OURS, what is kept stands while the new light is on its way, and is made anew tile by tile
  renew(): void { this.version++; }
  drop(): void {
    this.tiles.clear();
    this.dropFiner(this.finer);
  }
  // source: OURS, the coarse sky stands while the room of the finer tiles comes, goes or moves
  dropFiner(finer: number): void {
    for (const [name, { tile }] of this.tiles) if (tile.level > COARSEST_LEVEL) this.tiles.delete(name);
    this.finer = finer;
    this.free = Array.from({ length: finer }, (_, i) => COARSE_SLOTS + finer - 1 - i);
  }
  moreFiner(more: number): void {
    this.free.unshift(...Array.from({ length: more }, (_, i) => this.room + more - 1 - i));
    this.finer += more;
  }
  get room(): number { return COARSE_SLOTS + this.finer; }

  private wear(tile: SkyTile, { eye, held }: Pick<SkyWanted, 'eye' | 'held'>): number {
    const kept = this.get(tile);
    if (!kept) return Infinity;
    const slid = len(sub(eye, kept.eye)) / held;
    return kept.version === this.version ? slid : Math.max(1, slid);
  }

  // source: OURS, a tile whose own light is as smooth as its every second texel is not cut finer, however long the lens
  finest(tile: SkyTile): KeptTile | undefined {
    let found: KeptTile | undefined;
    for (const kept of this.holding(tile)) {
      if (!found || kept.tile.level > found.tile.level) found = kept;
      if (kept.apart !== undefined && kept.apart < LEAST_APART) break;
    }
    return found;
  }

  private holding(tile: SkyTile): readonly KeptTile[] {
    const found: KeptTile[] = [];
    for (const level of this.levels()) {
      const kept = level > tile.level ? undefined : this.get(above(tile, level));
      if (kept) found.push(kept);
    }
    return found;
  }
  private levels(): readonly number[] { return [...new Set(this.all.map(({ tile }) => tile.level))].sort((a, b) => a - b); }

  private smoothAbove(tile: SkyTile): boolean {
    return this.holding(tile).some(kept => kept.tile.level < tile.level && kept.apart !== undefined && kept.apart < LEAST_APART);
  }

  // source: OURS, coarse before fine so that the first picture has a sky, all six of the coarsest before any finer since a picture that marches a galaxy waits for them, what is seen before all other directions, what is missing before what is worn
  wanted(ask: SkyWanted, most: number): readonly SkyTile[] {
    const { seen, round, level } = ask, missing: SkyTile[] = [], worn: { tile: SkyTile; wear: number }[] = [];
    const ladder = ladderTo(level), before = ladder.at(-2) ?? level;
    const inTurn = unique([...seen.map(tile => above(tile, COARSEST_LEVEL)), ...everyTile(COARSEST_LEVEL, seen[0]?.shell), ...ladder.slice(0, -1).flatMap(at => seen.map(tile => above(tile, at))), ...seen, ...round.map(tile => above(tile, before))]);
    for (const tile of inTurn) {
      if (this.smoothAbove(tile)) continue;
      const wear = this.wear(tile, ask);
      if (wear === Infinity) missing.push(tile);
      else if (wear >= 1) worn.push({ tile, wear });
    }
    worn.sort((a, b) => b.wear - a.wear);
    return [...missing, ...worn.map(({ tile }) => tile)].slice(0, most);
  }

  // source: OURS, rounds go on where the fewest have been, in the tiles that serve the view
  calmer(seen: readonly SkyTile[], rounds: number, most: number): readonly KeptTile[] {
    const serving = new Set(seen.flatMap(tile => this.finest(tile) ?? []));
    return [...serving].filter(kept => kept.rounds < rounds).sort((a, b) => a.rounds - b.rounds).slice(0, most);
  }
  stands(tile: SkyTile, ask: Pick<SkyWanted, 'eye' | 'held'>): boolean { return this.wear(tile, ask) < 1; }

  touch(tiles: readonly SkyTile[]): void {
    this.clock++;
    for (const tile of tiles) for (const kept of this.holding(tile)) kept.used = this.clock;
  }

  // source: OURS, no room is a coarser sky and never a hole: the coarsest tiles are not given up
  slotFor(tile: SkyTile): number | undefined {
    const had = this.get(tile);
    if (had) return had.slot;
    if (tile.level <= COARSEST_LEVEL) return tile.face;
    const free = this.free.pop();
    if (free !== undefined) return free;
    let oldest: KeptTile | undefined;
    for (const kept of this.tiles.values()) if (kept.tile.level > COARSEST_LEVEL && kept.used < (oldest?.used ?? this.clock)) oldest = kept;
    if (!oldest) return undefined;
    this.tiles.delete(nameOf(oldest.tile));
    return oldest.slot;
  }

  put(tile: SkyTile, slot: number, eye: Vector3, nowS: number, apart?: number, rounds = 1): void {
    this.tiles.set(nameOf(tile), { tile, slot, eye, version: this.version, rounds, cameS: this.get(tile)?.cameS ?? nowS, used: this.clock, apart });
  }

  // source: OURS, a finer tile passes over from the coarser one under it by time and not by frames
  shown({ tile, cameS }: KeptTile, nowS: number): number {
    return tile.level <= COARSEST_LEVEL ? 1 : Math.min(1, Math.max(0, (nowS - cameS) / this.passesInS));
  }
  under(kept: KeptTile): KeptTile | undefined { return this.holding(kept.tile).filter(({ tile }) => tile.level < kept.tile.level).at(-1); }
  passing(nowS: number): boolean { return this.all.some(kept => this.shown(kept, nowS) < 1); }

  // source: OURS, whether each direction of the view has a tile, however coarse
  covers(seen: readonly SkyTile[]): boolean { return seen.every(tile => this.finest(tile)); }
  // source: OURS, a ray that is bent may look anywhere, and is answered once every direction has a tile
  get whole(): boolean { return everyTile(COARSEST_LEVEL).every(tile => this.get(tile)); }
}

// source: OURS, a level finer takes four times the room, so a device with little of it sees a coarser sky
export function levelWithin(tilesAt: (level: number) => number, finest: number, slots: number): number {
  let level = finest;
  while (level > COARSEST_LEVEL && everyTile(COARSEST_LEVEL).length + ladderTo(level).slice(1).reduce((sum, at) => sum + tilesAt(at), 0) > slots) level--;
  return level;
}
