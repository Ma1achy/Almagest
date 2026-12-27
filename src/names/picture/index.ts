/**
 * Pictures that know where they were taken. The one record (place.ts) in three carriers, best first when read:
 *   text           whole record in a chunk of the PNG: as long as nobody saves the file anew
 *   transparency   core record: a PNG that was cut, turned by quarters or mirrored, but not scaled
 *   colours        core record, out of sight: also after scaling and packing, as far as docs/ports/port-names.md says
 *   print          only when asked for: dots or a QR code that can be seen (../print), for paper and photographs of a screen
 * Nothing leaves the machine. All of it may run in a worker (worker.ts).
 */
import { fromLayers, fromText, layersOf, placeHash, readHash, readPlace, toText, writePlace, type PlaceRecord, type ReadPlace } from '../place';
import { fitsAlpha, markAlpha, readAlpha } from './alpha';
import { markColours, pattern } from './read/mark';
import { chunk, decodePng, encodePng, join, SIGN, type Picture } from './png';
import { readHidden, type ReadOptions } from './read';
import { spectrum } from './tile';
import { codeWords } from './words';
import { print, type Design } from '../print/index';
import { readQr } from '../print/qr-read';
import { grey, MAX_PIXELS } from '../print/see';
import { readStrip } from '../print/strip';

export type { Picture, ReadOptions };
export interface Answer extends ReadPlace { from: 'text' | 'transparency' | 'colours' | 'print' }
/** Most pixels, and most bytes of a file, that are looked at. */
export const MOST_PIXELS = 4e7, MOST_FILE = 1 << 27;
const WORD = 'Almagest place';
const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

/** A copy with the record hidden in it. `record` null leaves the picture as it is. Throws RangeError for a place that cannot be told so shortly. */
export function mark(p: Picture, record: PlaceRecord | null, o: { /** 1 is meant to be just out of sight. */ strength?: number; alpha?: boolean } = {}): Picture {
  const out = { width: p.width, height: p.height, data: new Uint8ClampedArray(p.data) };
  if (!record) return out;
  const t = pattern(spectrum(codeWords(layersOf(record))), p.width, p.height), strength = o.strength ?? 1;
  if (strength > 0) markColours(out.data, p.width, p.height, t, strength);
  if (o.alpha ?? true) {
    const full = writePlace(record, 'whole');
    markAlpha(out.data, p.width, p.height, t, fitsAlpha(p.width, p.height, full.length) ? full : writePlace(record, 'core'));
  }
  return out;
}
export function read(p: Picture, o: ReadOptions = {}): Answer | null {
  if (!(p.width > 0 && p.height > 0 && p.width * p.height <= MOST_PIXELS) || p.data.length < p.width * p.height * 4) return null;
  const clear = readAlpha(p.data, p.width, p.height), place = clear && readPlace(clear);
  if (place) return { ...place, from: 'transparency' };
  const found = readHidden(p.data, p.width, p.height, o), got = found && fromLayers(found);
  return got ? { ...got, from: 'colours' } : readPrint(p);
}
/** Dots or a QR code of ours that can be seen in the picture. */
export function readPrint(p: Picture): Answer | null {
  if (p.width * p.height > MAX_PIXELS) return null;
  const g = grey(p.data, p.width, p.height), core = readStrip(g), dots = core && fromLayers({ core });
  if (dots) return { ...dots, from: 'print' };
  const text = readQr(g), got = text === null ? null : readHash(text);
  return got && { ...got, from: 'print' };
}
export interface Dress { record: PlaceRecord; /** Out of sight in the colours. */ hidden: boolean; print?: { design: Design; name: string; /** The page's address without its part after the #. */ base: string } }
/** A PNG that goes out of the album, with its place in it. Its other chunks go over as they are. Null for a file that is not a plain PNG: it is left alone. */
export async function dress(file: Uint8Array, o: Dress): Promise<Uint8Array | null> {
  const parts = chunks(file), was = parts && await decodePng(file); if (!was) return null;
  let p: Picture = was;
  if (o.print) { const q = print({ w: p.width, h: p.height, data: p.data }, { design: o.print.design, name: o.print.name, core: layersOf(o.record).core, link: o.print.base + placeHash(o.record, 'core') }); p = { width: q.w, height: q.h, data: q.data }; }
  const extra = parts!.filter(c => !['IHDR', 'IDAT', 'IEND', 'sRGB'].includes(c.kind) && !(o.hidden && isPlace(file, c)))
    .map(c => file.subarray(c.at, c.end));
  if (o.hidden) extra.push(placeChunk(o.record));
  return encodePng(o.hidden ? mark(p, o.record) : p, extra, parts!.some(c => c.kind === 'sRGB'));
}
/** The whole record as a chunk of a PNG. */
export const placeChunk = (r: PlaceRecord) => chunk('tEXt', ascii(`${WORD}\0${toText(writePlace(r, 'whole'))}`));
/** The same PNG with the whole record as text, its picture untouched; null for another kind of file. An older record in it is taken out. */
export function attach(file: Uint8Array, r: PlaceRecord): Uint8Array | null {
  const parts = chunks(file); if (!parts) return null;
  const kept = parts.filter(c => !isPlace(file, c)).map(c => file.subarray(c.at, c.end));
  return join([file.subarray(0, 8), kept[0]!, placeChunk(r), ...kept.slice(1)]);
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
/** A PNG with all three carriers. No canvas in between, which would round colours by their transparency. */
export const markFile = async (p: Picture, r: PlaceRecord | null): Promise<Uint8Array> => encodePng(mark(p, r), r ? [placeChunk(r)] : []);
/** `decode` turns kinds this code does not know (JPEG, WebP, AVIF) into pixels: the browser's own decoder. */
export async function readFile(file: Uint8Array, decode: (file: Uint8Array) => Promise<Picture | null>, o: ReadOptions = {}): Promise<Answer | null> {
  if (file.length > MOST_FILE) return null;
  const said = readText(file); if (said) return said;
  const p = await decodePng(file) ?? await decode(file);
  return p && read(p, o);
}
