import type { MarkCollection } from './marks';
import type { MarkLayer } from '../../../core/plugs/views';
import type { Entry } from '../../run/things/items';
import { Table } from '../../../core/memory/table';
import { VolumeShelf, type VolumeNews } from '../picture/volume-shelf';
import { RELIEF_WORDS } from '../ground/relief-layout';
import { SOIL_WORDS } from '../matter/surface/soil-layout';
import { Spectra } from './light/spectra';
import { broken } from '../../../core/result';
import type { Frame, FramePosition, Vec3 } from '../../../core/physics/frames/coordinates';
import { withRows } from '../volume/nebulae/sent';
import { webLightAfter } from '../web/arrived';
import { FlatRows, type FlatEdits } from './rows';
import type { Ahead } from './rows/ahead.gpu';
import { FreePlaces, RunPlaces } from './rows/places';
import { passingStep, passingWord } from '../crowds/passing.twin';
import type { Shows } from '../../run/level/comings';
import { SolidScene, SolidSender, type SolidEdit } from '../things/scene';
import type { PackedWebLight, WebLightUpdate } from '../picture/contract';

export const Shape = { disc: 0, square: 1, diamond: 2, cross: 3, pin: 4 } as const;
export type MarkShape = typeof Shape[keyof typeof Shape];
export type FlatPoint = readonly [number, number, number];
export type BitmapFont = Readonly<Record<string, string>>;
export const SCREEN = 0xffffffff;
// source: ./pass.wgsl space_of, the upper half of the word is the share of the pixels
export const spaceAt = (word: number) => word === SCREEN ? SCREEN : word & 0xffff;
export const waterRows = new Table('WATER', {
  high: 1, low: 1, location: 1, sun: 1, beam: 1, sky: 1, extinction: 1, deep: 1, boundary: 1, spectrum: 1, grains: 1, spread: 1, returned: 1, returnedSpread: 1, foam: 1, level: 1,
} as const);
export const WATER_VERTEX_WORDS = 4 * waterRows.rows;
const ZERO: Vec3 = [0, 0, 0], MARK = new Float64Array(3);

function position(rows: FlatRows, at: number, frame: number, p: ArrayLike<number>, from: number, colour: number) {
  const f = rows.floats, u = rows.words, x = p[from]!, y = p[from + 1]!, z = p[from + 2]!;
  colour >>>= 0;
  const a = Math.fround(x), b = Math.fround(y), c = Math.fround(z);
  const dx = Math.fround(x - a), dy = Math.fround(y - b), dz = Math.fround(z - c);
  if (f[at] === a && f[at + 1] === b && f[at + 2] === c && u[at + 3] === colour &&
      f[at + 4] === dx && f[at + 5] === dy && f[at + 6] === dz && u[at + 7] === frame) return false;
  f[at] = a; f[at + 1] = b; f[at + 2] = c; u[at + 3] = colour;
  f[at + 4] = dx; f[at + 5] = dy; f[at + 6] = dz; u[at + 7] = frame;
  return true;
}

function glyph(art: string) {
  const bits = new Uint32Array(4);
  const rows = art.split('/');
  let width = 0;
  rows.forEach((row, y) => {
    width = Math.max(width, row.length);
    if (width > 8 || y >= 16) broken('Use a glyph of at most 8 by 16 dots', RangeError);
    for (let x = 0; x < row.length; x++) if (row[x] === '#') bits[y >> 2]! |= 1 << ((y & 3) * 8 + x);
  });
  return { bits, width, height: rows.length };
}

// source: FlatScene.take, the places of the water's corners and waves among the tables
export const WATER_TABLES: readonly number[] = [6, 7];

export interface FlatSpace { frame: Frame; cell: FlatPoint }
// source: ESTIMATE, scenes for which the place of a body that is gone is kept free, far longer than any picture stands
export const PLACE_KEPT = 120;

export class FlatScene {
  by = '';
  owners?: Map<FlatRows, string[]>;
  beside?: { slot: number; level: 'web' | 'sea'; address: string; words: Uint32Array; inline?: boolean; galaxy?(row: number): Int32Array | undefined }[];
  litStars = false;
  webLight?: PackedWebLight;
  markLayers?: ReadonlySet<MarkLayer>;
  markCollection?: MarkCollection;
  marksLayer(layer: MarkLayer) { return !this.markLayers || this.markLayers.has(layer); }
  readonly relief = new FlatRows(RELIEF_WORDS);
  readonly soil = new FlatRows(SOIL_WORDS);
  readonly water = new FlatRows(WATER_VERTEX_WORDS);
  readonly waves = new FlatRows(4);
  readonly soilSlots = new Map<Uint32Array, number>();
  readonly soilTiles = new Map<string, number>();
  readonly soilRuns = new RunPlaces();
  readonly reliefPlaces = new FreePlaces<Float32Array>();
  readonly spectra = new Spectra();
  readonly solids = new SolidScene();
  readonly standing: Entry[] = [];
  readonly solidsOut = new SolidSender();
  readonly marks = new FlatRows(12);
  readonly lines = new FlatRows(8);
  readonly patches = new FlatRows(8);
  readonly letters = new FlatRows(16);
  readonly groups = [this.patches, this.lines, this.marks, this.letters];
  readonly tables = [...this.groups, this.spectra, this.soil, this.water, this.waves, this.relief];
  readonly spaces: FlatSpace[] = [];
  private readonly placed: number[] = [];
  private turn = 0;
  readonly volumes = new VolumeShelf();
  private signs = new Map<string, ReturnType<typeof glyph>>();
  constructor(font: BitmapFont = {}) {
    for (const c in font) this.signs.set(c, glyph(font[c]!));
  }

  take(transfer: ArrayBuffer[]) {
    const groups = this.relief.changed ? [...this.groups, this.spectra, this.soil, this.water, this.waves, this.relief] :
      this.water.changed || this.waves.changed ? [...this.groups, this.spectra, this.soil, this.water, this.waves] :
      this.soil.changed ? [...this.groups, this.spectra, this.soil] : this.litStars || this.spectra.changed ? [...this.groups, this.spectra] : this.groups;
    return groups.map(rows => {
      const edit = rows.take();
      if (edit) transfer.push(edit.spans.buffer, edit.data.buffer);
      return edit;
    });
  }

  apply({ spaces, edits, volumes, solids, webLight }: { spaces: FlatSpace[]; edits: (FlatEdits | undefined)[]; volumes?: VolumeNews; solids?: SolidEdit; webLight?: WebLightUpdate | null }, ahead?: readonly (Ahead | undefined)[]) {
    if (volumes) this.volumes.apply(volumes);
    if (solids) this.solids.apply(solids);
    if (webLight === null) this.webLight = undefined;
    else if (webLight) {
      this.webLight = webLightAfter(this.webLight, webLight);
    }
    this.spaces.length = 0;
    for (const space of spaces) this.spaces.push(withRows(space, this.volumes));
    this.applyRows(edits, ahead);
  }

  // source: OURS, a body goes on along its way while the rows of the next answer are still brought; the rows that stand name it by the same place
  moveSpaces(spaces: readonly FlatSpace[]) {
    for (const [i, { frame, cell }] of spaces.entries()) {
      const stands = this.spaces[i];
      if (stands?.frame.id === frame.id && stands.cell.every((x, k) => x === cell[k])) this.spaces[i] = { ...stands, frame };
    }
  }

  applyRows(edits: readonly (FlatEdits | undefined)[], ahead?: readonly (Ahead | undefined)[]) {
    for (let i = 0; i < edits.length; i++) {
      const edit = edits[i];
      if (edit) this.tables[i]!.apply(edit, ahead?.[i]);
    }
  }

  clear() {
    this.volumes.begin();
    this.standing.length = 0;
    this.soil.clear();
    this.relief.clear();
    this.water.clear();
    this.waves.clear();
    this.spectra.clear();
    this.turn++;
    // source: OURS, rows, hits and lights that outlive a scene name a body by its place among the spaces, so a body keeps its place while others come and go; what else hung on the space is of the scene that ends
    this.spaces.forEach(({ frame, cell }, i) => { this.spaces[i] = { frame, cell }; });
    while (this.spaces.length && this.isFree(this.spaces.length - 1)) this.spaces.pop();
    for (let i = 0; i < this.groups.length; i++) this.groups[i]!.clear();
  }

  // source: OURS, a cell of the wide web is a place of the eye and no body, and new ones come with every step
  private isFree(place: number) { return this.turn - this.placed[place]! > (this.spaces[place]!.cell[0] || this.spaces[place]!.cell[1] || this.spaces[place]!.cell[2] ? 0 : PLACE_KEPT); }

  space(frame: Frame, cell: FlatPoint = ZERO) {
    let free = -1;
    for (let i = 0; i < this.spaces.length; i++) {
      const s = this.spaces[i]!;
      if (s.frame.id === frame.id && s.cell[0] === cell[0] && s.cell[1] === cell[1] && s.cell[2] === cell[2]) {
        if (this.placed[i] !== this.turn) this.spaces[i] = { frame, cell };
        this.placed[i] = this.turn;
        return i;
      }
      if (free < 0 && this.isFree(i)) free = i;
    }
    if (free < 0) free = this.spaces.length;
    this.spaces[free] = { frame, cell };
    this.placed[free] = this.turn;
    return free;
  }

  at(place: FramePosition, colour: number, sizePx: number, leastPx = 1, shape: MarkShape = Shape.disc) {
    this.mark(this.space(place.frame, place.cell), place.offset[0], place.offset[1], place.offset[2], colour, sizePx, leastPx, shape);
  }

  mark(frame: number, x: number, y: number, z: number, colour: number, sizePx: number, leastPx = 1, shape: MarkShape = Shape.disc, diameterM = 0) {
    if (!this.marksLayer('marks')) return;
    const r = this.marks, i = r.next(), f = r.floats;
    if (this.owners) this.own(r, i);
    MARK[0] = x; MARK[1] = y; MARK[2] = z;
    const changed = position(r, i, frame, MARK, 0, colour);
    if (!changed && f[i + 8] === Math.fround(sizePx) && f[i + 9] === Math.fround(leastPx) &&
        r.words[i + 10] === shape && f[i + 11] === Math.fround(diameterM)) return;
    f[i + 8] = sizePx; f[i + 9] = leastPx; r.words[i + 10] = shape; f[i + 11] = diameterM;
    r.dirty(i);
  }

  private own(rows: FlatRows, at: number) {
    let all = this.owners!.get(rows);
    if (!all) this.owners!.set(rows, all = []);
    all[at / rows.stride] = this.by;
  }

  private vertex(rows: FlatRows, frame: number, p: FlatPoint, colour: number) {
    const i = rows.next();
    if (this.owners) this.own(rows, i);
    if (position(rows, i, frame, p, 0, colour)) rows.dirty(i);
  }

  line(frame: number, a: FlatPoint, b: FlatPoint, colour: number) {
    if (!this.marksLayer('lines')) return;
    this.vertex(this.lines, frame, a, colour);
    this.vertex(this.lines, frame, b, colour);
  }

  triangle(frame: number, a: FlatPoint, b: FlatPoint, c: FlatPoint, colour: number) {
    this.vertex(this.patches, frame, a, colour);
    this.vertex(this.patches, frame, b, colour);
    this.vertex(this.patches, frame, c, colour);
  }

  mesh(frame: number, xyz: ArrayLike<number>, indices: ArrayLike<number>, colour: number, stride = 3) {
    if (indices.length % 3) broken('Supply three corners per triangle', RangeError);
    const r = this.patches;
    r.reserve(r.count + indices.length);
    for (let k = 0; k < indices.length; k++) {
      const i = r.next(), o = indices[k]! * stride;
      if (this.owners) this.own(r, i);
      if (position(r, i, frame, xyz, o, colour)) r.dirty(i);
    }
  }

  waveTable(rows: readonly (readonly number[])[]) {
    const r = this.waves, start = r.count;
    for (const row of rows) {
      const i = r.next(), f = r.floats;
      let changed = false;
      for (let k = 0; k < 4; k++) {
        const x = Math.fround(row[k]!);
        if (f[i + k] === x) continue;
        f[i + k] = x;
        changed = true;
      }
      if (changed) r.dirty(i);
    }
    return start;
  }

  waterVertex(frame: number, p: FlatPoint, words: ArrayLike<number>) {
    const r = this.water, i = r.next(), f = r.floats;
    let changed = position(r, i, frame, p, 0, 0);
    for (let k = 8; k < r.stride; k++) {
      const x = Math.fround(words[k - 8]!);
      if (f[i + k] === x) continue;
      f[i + k] = x;
      changed = true;
    }
    if (changed) r.dirty(i);
  }

  pass(from: ArrayLike<number>, [begins, ends]: Shows) {
    const word = passingWord(passingStep(begins), passingStep(ends));
    if (word) this.groups.forEach((rows, n) => {
      for (let i = from[n]!; i < rows.count; i++) {
        const at = i * rows.stride + 7;
        if (rows.words[at] === SCREEN) continue;
        rows.words[at] = spaceAt(rows.words[at]!) | word;
        rows.dirty(at - 7);
      }
    });
  }

  lettersEnd(from: number) {
    const { floats, words, count } = this.letters;
    let end = 0;
    for (let i = from * 16; i < count * 16; i += 16) end = Math.max(end, floats[i + 8]! + (words[i + 11]! & 255) * floats[i + 10]!);
    return end;
  }

  textWidth(text: string, dotPx = 1) {
    let dots = 0;
    for (const c of text) dots += c === ' ' ? 4 : 1 + (this.signs.get(c) ?? this.signs.get('?'))!.width;
    return dots * dotPx;
  }

  text(frame: number, p: FlatPoint, text: string, colour: number, xPx = 0, yPx = 0, dotPx = 1) {
    if (!this.marksLayer('letters')) return;
    const r = this.letters;
    for (const c of text) {
      if (c === ' ') { xPx += dotPx * 4; continue; }
      const g = this.signs.get(c) ?? this.signs.get('?');
      if (!g) broken('Supply the bitmap font to FlatScene before writing letters');
      const i = r.next(), f = r.floats, u = r.words;
      if (this.owners) this.own(r, i);
      const changed = position(r, i, frame, p, 0, colour);
      const size = g.width | (g.height << 8);
      if (changed || f[i + 8] !== Math.fround(xPx) || f[i + 9] !== Math.fround(yPx) || f[i + 10] !== Math.fround(dotPx) ||
          u[i + 11] !== size || u[i + 12] !== g.bits[0] || u[i + 13] !== g.bits[1] || u[i + 14] !== g.bits[2] || u[i + 15] !== g.bits[3]) {
        f[i + 8] = xPx; f[i + 9] = yPx; f[i + 10] = dotPx; u[i + 11] = size;
        u.set(g.bits, i + 12);
        r.dirty(i);
      }
      xPx += (g.width + 1) * dotPx;
    }
  }
}
