import { succeeded, type Result } from '../../core/result';
import { fromLayers, fromText, layersOf, placeHash, readHash, readPlace, toText, writePlace, type PlaceFault, type PlaceRecord, type ReadPlace } from '../place';
import { fitsAlpha, markAlpha, readAlpha } from './alpha';
import { markColours, pattern } from './read/mark';
import { chunk, decodePng, encodePng, join, SIGN, type PngFault, type Picture } from './png';
import { readHidden, type ReadOptions } from './read';
import { spectrum } from './tile';
import { codeWords } from './words';
import { print, type PrintFault, type Design } from '../print/index';
import { readQr } from '../print/qr-read';
import { grey, MAX_PIXELS } from '../print/see';
import { readStrip } from '../print/strip';
import { readSaveHash } from '../saving/archive';
import { placeFromSave } from './doors/save-place';

export type { Picture, ReadOptions };
export interface Answer extends ReadPlace { from: 'text' | 'transparency' | 'colours' | 'print' }
type Pixels = number;
type Bytes = number;
export const MOST_PIXELS: Pixels = 4e7;
export const MOST_FILE: Bytes = 1 << 27;
const WORD = 'Almagest place';
const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

type PictureFault = PlaceFault | PngFault | PrintFault;

export function mark(p: Picture, record: PlaceRecord | null, o: {   strength?: number; alpha?: boolean } = {}): Result<Picture, PlaceFault> {
  const out = { width: p.width, height: p.height, data: new Uint8ClampedArray(p.data) };
  if (!record) return succeeded(out);
  const layers = layersOf(record);
  if (!layers.ok) return layers;
  const t = pattern(spectrum(codeWords(layers.value)), p.width, p.height), strength = o.strength ?? 1;
  if (strength > 0) markColours(out.data, p.width, p.height, t, strength);
  if (o.alpha ?? true) {
    const full = writePlace(record, 'whole');
    if (!full.ok) return full;
    const place = fitsAlpha(p.width, p.height, full.value.length) ? full : writePlace(record, 'core');
    if (!place.ok) return place;
    markAlpha(out.data, p.width, p.height, t, place.value);
  }
  return succeeded(out);
}
export function read(p: Picture, o: ReadOptions = {}): Answer | null {
  if (!(p.width > 0 && p.height > 0 && p.width * p.height <= MOST_PIXELS) || p.data.length < p.width * p.height * 4) return null;
  const clear = readAlpha(p.data, p.width, p.height), place = clear && readPlace(clear);
  if (place) return { ...place, from: 'transparency' };
  const found = readHidden(p.data, p.width, p.height, o), got = found && fromLayers(found);
  return got ? { ...got, from: 'colours' } : readPrint(p);
}
export function readPrint(p: Picture): Answer | null {
  if (p.width * p.height > MAX_PIXELS) return null;
  const g = grey(p.data, p.width, p.height);
  if (!g.ok) return null;
  const core = readStrip(g.value), dots = core && fromLayers({ core });
  if (dots) return { ...dots, from: 'print' };
  const text = readQr(g.value);
  if (text === null) return null;
  const saved = readSaveHash(text), record = saved && placeFromSave(saved);
  if (record) return { record, missing: [], from: 'print' };
  const got = readHash(text);
  return got && { ...got, from: 'print' };
}
export interface Dress { record: PlaceRecord;   hidden: boolean; print?: { design: Design; name: string;   base: string } }
export async function dress(file: Uint8Array, o: Dress): Promise<Result<Uint8Array | null, PictureFault>> {
  const parts = chunks(file);
  if (!parts) return succeeded(null);
  const was = await decodePng(file);
  if (!was) return succeeded(null);
  let p: Picture = was;
  if (o.print) {
    const layers = layersOf(o.record);
    if (!layers.ok) return layers;
    const hash = placeHash(o.record, 'core');
    if (!hash.ok) return hash;
    const result = print({ w: p.width, h: p.height, data: p.data }, {
      design: o.print.design, name: o.print.name, core: layers.value.core, link: o.print.base + hash.value,
    });
    if (!result.ok) return result;
    p = { width: result.value.w, height: result.value.h, data: result.value.data };
  }
  const extra = parts.filter(c => !['IHDR', 'IDAT', 'IEND', 'sRGB'].includes(c.kind) && !(o.hidden && isPlace(file, c)))
    .map(c => file.subarray(c.at, c.end));
  if (o.hidden) {
    const text = placeChunk(o.record);
    if (!text.ok) return text;
    extra.push(text.value);
    const marked = mark(p, o.record);
    if (!marked.ok) return marked;
    p = marked.value;
  }
  return encodePng(p, extra, parts.some(c => c.kind === 'sRGB'));
}
export function placeChunk(r: PlaceRecord): Result<Uint8Array, PlaceFault> {
  const place = writePlace(r, 'whole');
  if (!place.ok) return place;
  return succeeded(chunk('tEXt', ascii(WORD + '\0' + toText(place.value))));
}
export function attach(file: Uint8Array, r: PlaceRecord): Result<Uint8Array | null, PlaceFault> {
  const parts = chunks(file);
  if (!parts) return succeeded(null);
  const text = placeChunk(r);
  if (!text.ok) return text;
  const kept = parts.filter(c => !isPlace(file, c)).map(c => file.subarray(c.at, c.end));
  return succeeded(join([file.subarray(0, 8), kept[0]!, text.value, ...kept.slice(1)]));
}
interface Chunk { at: number; end: number; kind: string }
function chunks(f: Uint8Array): Chunk[] | null {
  if (f.length < 33 || f.length > MOST_FILE || !SIGN.every((b, i) => f[i] === b)) return null;
  const v = new DataView(f.buffer, f.byteOffset, f.length), out: Chunk[] = [];
  for (let i = 8; i + 12 <= f.length;) { const n = v.getUint32(i), end = i + 12 + n; if (end > f.length || out.length > 100000) return null; out.push({ at: i, end, kind: String.fromCharCode(...f.subarray(i + 4, i + 8)) }); i = end; }
  return out[0]?.kind === 'IHDR' ? out : null;
}
const isPlace = (f: Uint8Array, c: Chunk) => c.kind === 'tEXt' && c.end - c.at > 12 + WORD.length && String.fromCharCode(...f.subarray(c.at + 8, c.at + 9 + WORD.length)) === `${WORD}\0`;
export function readText(file: Uint8Array): Answer | null {
  for (const c of chunks(file) ?? []) if (isPlace(file, c)) { let s = ''; for (let i = c.at + 9 + WORD.length; i < c.end - 4; i += 8192) s += String.fromCharCode(...file.subarray(i, Math.min(c.end - 4, i + 8192))); const b = fromText(s), got = b && readPlace(b); if (got) return { ...got, from: 'text' }; }
  return null;
}
export async function markFile(p: Picture, r: PlaceRecord | null): Promise<Result<Uint8Array, PictureFault>> {
  const marked = mark(p, r);
  if (!marked.ok) return marked;
  if (!r) return encodePng(marked.value);
  const text = placeChunk(r);
  if (!text.ok) return text;
  return encodePng(marked.value, [text.value]);
}
export async function readFile(file: Uint8Array, decode: (file: Uint8Array) => Promise<Picture | null>, o: ReadOptions = {}): Promise<Answer | null> {
  if (file.length > MOST_FILE) return null;
  const said = readText(file); if (said) return said;
  const p = await decodePng(file) ?? await decode(file);
  return p && read(p, o);
}
