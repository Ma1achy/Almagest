import type { Vector3 } from '../../../core/math/vec';
import { toBall } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import { STORE, faceOf, onFace } from '../../../core/math/geometry/cube';
import { NONE } from '../../../core/physics/matter/types';
import { placeKey, placeParts, type TileAt } from '../../../universe/address/place-key';
import { BOUNDS_WORDS, reliefBounds, soilsPresent } from '../ground/relief';
import type { GroundSamples } from '../matter/gives';
import { len, sub } from '../../../core/math/vec';
import { gridFaces } from '../debug-picture/surface/sphere';
import { ACROSS, BORDER, DEPOSIT_WORDS, EDGES_AT, FACETS, FACET_WORDS, RING_AT, GROUND_SIDE as SIDE, HEADER, NODE_WORDS, RELIEF_AT, ROCK_AT, ROCK_WORDS, SHELL_AT, SOILS_AT, SOIL_WORDS, allCovered } from '../matter/surface/soil';
import type { FlatScene } from '../debug-picture/scene';
import { keptPlaces } from '../debug-picture/rows/places';
import type { FrameReading } from '../level/world';

export interface SoilBatch {
  address: string;
  names: readonly string[];
  law?: { readonly id: string; readonly radiusM: number; readonly painted?: true };
  missing?: string;
  ranges: { first: number; count: number }[];
  firstPage: number;
  pages: number;
  vertices: number;
  frame: number;
  toBall?: Vector3;
}
interface Block { page: GroundSamples; first: number; count: number }
type Slots = Map<number, Map<number, number>>;

function neighbour(slots: Slots, tile: TileAt, x: number, y: number) {
  let { face, level } = tile;
  const width = SIDE * 2 ** level;
  let a = tile.i * SIDE + x, b = tile.j * SIDE + y;
  if (a < 0 || b < 0 || a >= width || b >= width) {
    const next = faceOf(onFace(face, (2 * a + 1) / width - 1, (2 * b + 1) / width - 1));
    face = next.face;
    a = Math.min(width - 1, Math.floor((next.u + 1) * width / 2));
    b = Math.min(width - 1, Math.floor((next.v + 1) * width / 2));
  }
  let centreX = a + .5, centreY = b + .5;
  while (slots.get((level + 1) * 6 + face)?.has(Math.floor(2 * centreX / SIDE) + Math.floor(2 * centreY / SIDE) * 2 ** (level + 1))) {
    centreX *= 2;
    centreY *= 2;
    level++;
  }
  a = Math.floor(centreX);
  b = Math.floor(centreY);
  for (; level >= 0; level--, a = Math.floor(a / 2), b = Math.floor(b / 2)) {
    const index = slots.get(level * 6 + face)?.get(Math.floor(a / SIDE) + Math.floor(b / SIDE) * 2 ** level);
    if (index !== undefined) return (index * SIDE + b % SIDE) * SIDE + a % SIDE;
  }
  return NONE;
}

function besideOf(slots: Slots, { face, level, i, j }: TileAt, x: number, y: number) {
  let a = i + x, b = j + y;
  if (a < 0 || b < 0 || a >= 2 ** level || b >= 2 ** level) return NONE;
  for (; level >= 0; level--, a >>= 1, b >>= 1) {
    const index = slots.get(level * 6 + face)?.get(a + b * 2 ** level);
    if (index !== undefined) return index;
  }
  return NONE;
}

const present = new WeakMap<Float32Array, number>();
function presentIn(relief: Float32Array) {
  const known = present.get(relief);
  if (known !== undefined) return known;
  const found = soilsPresent(relief);
  present.set(relief, found);
  return found;
}

const CORNER_VALUES = [[HEADER + FACET_WORDS * FACETS, NODE_WORDS], [ROCK_AT + ROCK_WORDS, DEPOSIT_WORDS]] as const;
const BORDER_NODES = Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => ({ n, a: n % (SIDE + 1), b: Math.floor(n / (SIDE + 1)) })).filter(({ a, b }) => a % SIDE === 0 || b % SIDE === 0);
const beside = (at: number) => at === 0 ? [0, -1] : at === SIDE ? [0, 1] : [0];
const joined = new WeakSet<Uint32Array>();
// source: Losasso and Hoppe 2004, what a page tells at its corners alone is straight between them, so beside a wider page its corners on the shared line take what that one tells there
function joinCorners(soil: FlatScene['soil'], pages: readonly GroundSamples[], first: number) {
  for (const [index, { rows, tile }] of pages.entries()) {
    const at = (first + index) * SOIL_WORDS, ring = soil.words.subarray(at + RING_AT, at + RING_AT + 9), wide = (slot: number) => slot === NONE ? tile.level : soil.words[slot * SOIL_WORDS + 5]!;
    const wider = ring.some(slot => wide(slot) < tile.level);
    if (!wider && !joined.has(rows!)) continue;
    if (wider) joined.add(rows!); else joined.delete(rows!);
    const own = new Float32Array(rows!.buffer, rows!.byteOffset, rows!.length);
    let changed = false;
    for (const { n, a, b } of BORDER_NODES) {
      let from: number = NONE;
      for (const y of beside(b)) for (const x of beside(a)) { const slot = ring[3 * (y + 1) + x + 1]!; if ((x || y) && wide(slot) < (from === NONE ? tile.level : wide(from))) from = slot; }
      const page = from === NONE ? undefined : pages[from - first]!, over = 2 ** (tile.level - (page?.tile.level ?? 0));
      const told = page && new Float32Array(page.rows!.buffer, page.rows!.byteOffset, page.rows!.length);
      const u = page ? (tile.i * SIDE + a) / over - page.tile.i * SIDE : 0, v = page ? (tile.j * SIDE + b) / over - page.tile.j * SIDE : 0;
      const p = Math.min(SIDE - 1, Math.max(0, Math.floor(u))), q = Math.min(SIDE - 1, Math.max(0, Math.floor(v))), s = u - p, t = v - q;
      for (const [start, words] of CORNER_VALUES) for (let k = 0; k < words; k++) {
        const here = (x: number, y: number) => told![start - HEADER + words * (y * (SIDE + 1) + x) + k]!, to = at + start + words * n + k;
        const value = Math.fround(told ? (1 - t) * ((1 - s) * here(p, q) + s * here(p + 1, q)) + t * ((1 - s) * here(p, q + 1) + s * here(p + 1, q + 1)) : own[start - HEADER + words * n + k]!);
        if (soil.floats[to] !== value) { soil.floats[to] = value; changed = true; }
      }
    }
    if (changed) soil.dirty(at + HEADER, at + SOIL_WORDS);
  }
}

interface Shell { readonly riseM: number; readonly lowM: number; readonly highM: number }
const shells = new WeakMap<GroundSamples['pointsM'], Shell>();
// source: the plane through three places of a ball of radius R lies d = sqrt(R^2 - c^2) from its middle, c the radius of the circle through them, which is no more than their longest side over the root of 3 where no angle is blunt; corners raised by R^2 / d - R carry the plane out to the ball
function shellOf(points: GroundSamples['pointsM'], radiusM: number): Shell {
  const known = shells.get(points);
  if (known) return known;
  let riseM = 0;
  gridFaces(SIDE, (a, b, c) => {
    const p = points[a]!, q = points[b]!, r = points[c]!, longest = Math.max(len(sub(q, p)), len(sub(r, p)), len(sub(r, q))), away = Math.min(len(p), len(q), len(r));
    riseM = Math.max(riseM, away ** 2 / Math.sqrt(away ** 2 - longest ** 2 / 3) - away);
  });
  const altitudes = points.map(point => len(point) - radiusM), shell = { riseM, lowM: Math.min(...altitudes), highM: Math.max(...altitudes) };
  shells.set(points, shell);
  return shell;
}

export function gatherSoil(reading: FrameReading, scene: FlatScene) {
  const groups = new Map<string, { batch: SoilBatch; blocks: Block[] }>();
  let first = 0, other = false;
  for (const item of reading.made!) {
    const start = first;
    first = item.ends[0]!;
    const count = first - start;
    if (!count || item.level !== 'ground' || item.pendingGround) continue;
    const { page } = item;
    if (!page?.rows) { other = true; continue; }
    const parts = placeParts(item.address);
    if (!parts.ok || !parts.value.body) { reading.faults.push('Supply a body key for ' + item.address); continue; }
    const address = placeKey({ ...parts.value, ground: undefined });
    const frame = scene.patches.words[start * scene.patches.stride + 7]!;
    const key = address + ':' + page.names.join('/') + ':' + (page.law ?? '') + (page.painted ? '*' : '');
    let group = groups.get(key);
    if (!group) {
      const ball = page.datum && toBall({ radiusM: page.radiusM, land: { datum: page.datum } });
      group = { batch: { address, names: page.names, ...ball && { toBall: ball }, ...(page.law || page.painted) && { law: { id: page.law ?? '', radiusM: page.radiusM, ...page.painted && { painted: true as const } } }, frame, ranges: [], firstPage: 0, pages: 0, vertices: 0 }, blocks: [] };
      groups.set(key, group);
    }
    const { batch, blocks } = group;
    if (page.missing) batch.missing = page.missing;
    blocks.push({ page, first: start, count });
    batch.vertices = Math.max(batch.vertices, count);
    const last = batch.ranges.at(-1);
    if (last && last.first + last.count === start) last.count += count;
    else batch.ranges.push({ first: start, count });
    item.packed = true;
  }
  const { soil, soilSlots, soilTiles, soilRuns, relief, reliefPlaces } = scene;
  const tileKey = (key: string, { face, level, i, j }: TileAt) => [key, face, level, i, j].join('/'), owners = new Set<string>();
  let coming = 0;
  reliefPlaces.begin();
  for (const { batch, blocks } of groups.values()) for (const { page } of blocks) if (page.relief) {
    owners.add(tileKey(batch.address, page.tile));
    coming += Number(reliefPlaces.keep(page.relief) === undefined);
  }
  if (groups.size) reliefPlaces.release(owners, coming);
  const runs = soilRuns.lay(new Map(Array.from(groups, ([key, { blocks }]) => [key, blocks.length])));
  if (!groups.size) { soilSlots.clear(); soilTiles.clear(); return; }
  const previous = new Map(soilSlots);
  soilSlots.clear();
  const batches: SoilBatch[] = [];
  const header = new Uint32Array(HEADER), spans = new Float32Array(2), spanWords = new Uint32Array(spans.buffer);
  const before = new Map(soilTiles);
  soilTiles.clear();
  const laid = Array.from(groups, ([key, group]) => ({ ...group, key, first: runs.get(key)!.first })).sort((a, b) => a.first - b.first);
  for (const { batch, blocks: requested, first: from, key } of laid) {
    const blocks = keptPlaces(requested, ({ page: { tile } }) => before.has(tileKey(key, tile)) ? before.get(tileKey(key, tile))! - from : undefined);
    batch.firstPage = from;
    soil.upTo(from + blocks.length);
    batch.pages = blocks.length;
    const slots: Slots = new Map();
    for (const [index, { page: { tile } }] of blocks.entries()) {
      const key = tile.level * 6 + tile.face;
      let level = slots.get(key);
      if (!level) slots.set(key, level = new Map());
      level.set(tile.i + tile.j * 2 ** tile.level, batch.firstPage + index);
    }
    const bounds = reliefBounds(blocks);
    for (const [index, { page, first, count }] of blocks.entries()) {
      const slot = from + index, at = slot * soil.stride, { tile } = page;
      header.set([first, count, batches.length, batch.frame, tile.face, tile.level, tile.i, tile.j]);
      for (let y = 0; y < ACROSS; y++) for (let x = 0; x < ACROSS; x++)
        header[8 + y * ACROSS + x] = neighbour(slots, tile, x - BORDER, y - BORDER);
      for (let n = 0; n < 9; n++) header[RING_AT + n] = besideOf(slots, tile, n % 3 - 1, Math.floor(n / 3) - 1);
      const shell = shellOf(page.pointsM, page.radiusM), part = page.detailShare ?? 1;
      spans.set([shell.lowM + part * Math.min(0, page.relief?.[0] ?? 0), shell.highM + part * Math.max(0, page.relief?.[1] ?? 0)]);
      header.set(spanWords, RING_AT + 9);
      soilSlots.set(page.rows!, slot);
      soilTiles.set(tileKey(key, tile), slot);
      const refresh = previous.get(page.rows!) !== slot;
      const above = tile.level ? slots.get((tile.level - 1) * 6 + tile.face)?.get((tile.i >> 1) + (tile.j >> 1) * 2 ** (tile.level - 1)) : undefined;
      if (refresh) {
        soil.words.set(header, at);
        soil.words.set(page.rows!, at + HEADER);
        soil.floats[at + SHELL_AT + 3] = page.radiusM;
        soil.dirty(at);
      } else if (header.some((word, i) => soil.words[at + i] !== word)) {
        soil.words.set(header, at);
        soil.dirty(at, at + HEADER);
      }
      const edges = page.rows![EDGES_AT - HEADER]! | (above === undefined ? 0 : above + 1) << 8;
      if (soil.words[at + EDGES_AT] !== edges) {
        soil.words[at + EDGES_AT] = edges;
        soil.dirty(at + EDGES_AT, at + EDGES_AT + 1);
      }
      if (page.relief) {
        const kept = reliefPlaces.keep(page.relief), place = kept ?? reliefPlaces.take(page.relief, tileKey(batch.address, tile)), start = place * relief.stride;
        const envelope = bounds.get(index)!;
        relief.upTo(reliefPlaces.end);
        if (kept === undefined) {
          relief.floats.set(page.relief, start);
          relief.floats.set(envelope, start);
          relief.dirty(start);
        } else if (envelope.some((value, i) => relief.floats[start + i] !== value)) {
          relief.floats.set(envelope, start);
          relief.dirty(start, start + BOUNDS_WORDS);
        }
        if (refresh || soil.words[at + RELIEF_AT] !== place + 1) {
          soil.words[at + RELIEF_AT] = place + 1;
          soil.floats[at + RELIEF_AT + 1] = page.detailShare ?? 1;
          soil.words[at + SOILS_AT] = presentIn(page.relief);
          const share = soil.floats[at + RELIEF_AT + 1]!, raised = !allCovered(soil.words[at + EDGES_AT]!);
          const nodeM = Math.hypot(...page.pointsM[0]!);
          soil.floats.set([raised ? share * Math.min(0, page.relief[0]!) : 0, raised ? share * Math.max(0, page.relief[1]!) + shell.riseM : 0,
            nodeM - page.radiusM - page.relief[BOUNDS_WORDS + STORE + 1]!, page.radiusM], at + SHELL_AT);
          soil.dirty(at + RELIEF_AT, at + SHELL_AT + 4);
        }
      }
    }
    joinCorners(soil, blocks.map(({ page }) => page), batch.firstPage);
    batches.push(batch);
  }
  reading.soil = { batches, other };
  reading.bytes += soil.bytes + relief.bytes;
}
