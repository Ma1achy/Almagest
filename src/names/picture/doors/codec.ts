import { isUniverse } from '../../../core/random/universe';
import { failed, succeeded, type Result } from '../../../core/result';
import { fromLayers, fromText, layersOf, placeHash, readHash, toText, type Missing, type PlaceFault } from '../../place';
import { print, printLabel, type PrintFault } from '../../print/index';
import { readQr } from '../../print/qr-read';
import { grey, MAX_PIXELS } from '../../print/see';
import { readStrip } from '../../print/strip';
import { packSave, readSaveHash, saveHash, unpackSave } from '../../saving/archive';
import { SAVE_FORMAT } from '../../saving/format';
import type { UniverseSave } from '../../saving/write';
import type { PrintDoor } from '../gives';
import { readAlpha } from '../alpha';
import { readPlace } from '../../place';
import { mark, MOST_FILE, placeChunk, readText, type Picture, type ReadOptions } from '../index';
import { chunk, decodePng, encodePng, SIGN, type PngFault } from '../png';
import { readHidden } from '../read';
import { tileSize } from '../read/mark';
import { dateCaption, placeFromSave, saveFromPlace } from './save-place';

export const SAVE_WORD = 'Almagest save';
const PLACE_WORD = 'Almagest place';
const ascii = (text: string) => Uint8Array.from(text, char => char.charCodeAt(0));

export type DoorSource = 'save-text' | 'text' | 'transparency' | 'colours' | 'print';
export type DoorFault =
  | PlaceFault
  | PngFault
  | PrintFault
  | { readonly kind: 'invalid-save'; readonly message: string }
  | { readonly kind: 'not-a-picture'; readonly message: string }
  | { readonly kind: 'no-door'; readonly message: string }
  | { readonly kind: 'bad-link'; readonly message: string };

export interface DoorReading {
  readonly save: UniverseSave;
  readonly from: DoorSource;
  readonly missing: readonly Missing[];
}

export interface DoorLinkReading {
  readonly save: UniverseSave;
  readonly from: 'save-link' | 'place-link';
  readonly missing: readonly Missing[];
}

export interface MarkDoorOptions {
  readonly hidden?: boolean;
  readonly print?: PrintDoor;
}

interface RawChunk {
  readonly at: number;
  readonly end: number;
  readonly kind: string;
}

function pngChunks(file: Uint8Array): RawChunk[] | null {
  if (file.length < 33 || file.length > MOST_FILE || !SIGN.every((byte, i) => file[i] === byte)) return null;
  const view = new DataView(file.buffer, file.byteOffset, file.length);
  const out: RawChunk[] = [];
  for (let i = 8; i + 12 <= file.length;) {
    const length = view.getUint32(i);
    const end = i + 12 + length;
    if (end > file.length || out.length > 100000) return null;
    out.push({ at: i, end, kind: String.fromCharCode(...file.subarray(i + 4, i + 8)) });
    i = end;
  }
  return out[0]?.kind === 'IHDR' ? out : null;
}

function isKeywordChunk(file: Uint8Array, part: RawChunk, word: string): boolean {
  return part.kind === 'tEXt' && part.end - part.at > 12 + word.length
    && String.fromCharCode(...file.subarray(part.at + 8, part.at + 9 + word.length)) === `${word}\0`;
}

function validateSave(save: UniverseSave): Result<UniverseSave, DoorFault> {
  if (!isUniverse(save.seed)) return failed({ kind: 'invalid-save', message: 'Choose a valid universe seed' });
  if (save.format !== SAVE_FORMAT) return failed({ kind: 'invalid-save', message: 'Unsupported save format version' });
  if (save.world !== undefined && (!Number.isInteger(save.world) || save.world < 0 || save.world > 254)) {
    return failed({ kind: 'invalid-save', message: 'Invalid world version in save' });
  }
  return succeeded(save);
}

export function saveChunk(save: UniverseSave): Result<Uint8Array, DoorFault> {
  const checked = validateSave(save);
  if (!checked.ok) return checked;
  return succeeded(chunk('tEXt', ascii(`${SAVE_WORD}\0${toText(packSave(checked.value))}`)));
}

export function readSaveText(file: Uint8Array): UniverseSave | null {
  for (const part of pngChunks(file) ?? []) {
    if (!isKeywordChunk(file, part, SAVE_WORD)) continue;
    let text = '';
    for (let i = part.at + 9 + SAVE_WORD.length; i < part.end - 4; i += 8192) {
      text += String.fromCharCode(...file.subarray(i, Math.min(part.end - 4, i + 8192)));
    }
    const bytes = fromText(text);
    const save = bytes && unpackSave(bytes);
    if (save) return save;
  }
  return null;
}

export function doorLink(save: UniverseSave, options: { readonly base?: string; readonly mode?: 'whole' | 'core' } = {}): Result<string, DoorFault> {
  const checked = validateSave(save);
  if (!checked.ok) return checked;
  const trimmed: UniverseSave = options.mode === 'core' ? { ...checked.value, changes: [], tiles: [] } : checked.value;
  return succeeded((options.base ?? '') + saveHash(trimmed));
}

export function readDoorLink(text: string): Result<DoorLinkReading, DoorFault> {
  const saved = readSaveHash(text);
  if (saved) return succeeded({ save: saved, from: 'save-link', missing: [] });
  const placed = readHash(text);
  if (placed) return succeeded({ save: saveFromPlace(placed.record), from: 'place-link', missing: placed.missing });
  return failed({ kind: 'bad-link', message: 'No Almagest save or place link was found' });
}

function qrLinkFor(save: UniverseSave, base: string): Result<string, DoorFault> {
  const full = doorLink(save, { base, mode: 'whole' });
  if (!full.ok) return full;
  if (full.value.length <= 1600) return full;
  const compact = doorLink(save, { base, mode: 'core' });
  if (compact.ok && compact.value.length <= 1600) return compact;
  const record = placeFromSave(save);
  if (record) {
    const hash = placeHash(record, 'core');
    if (hash.ok) return succeeded(base + hash.value);
  }
  return compact;
}

export async function markDoor(file: Uint8Array, save: UniverseSave, options: MarkDoorOptions = {}): Promise<Result<Uint8Array, DoorFault>> {
  const checked = validateSave(save);
  if (!checked.ok) return checked;
  const parts = pngChunks(file);
  if (!parts) return failed({ kind: 'not-a-picture', message: 'Give a valid PNG picture' });
  const decoded = await decodePng(file);
  if (!decoded) return failed({ kind: 'not-a-picture', message: 'The PNG picture could not be decoded' });

  const hidden = options.hidden ?? true;
  const record = placeFromSave(checked.value);
  let picture: Picture = decoded;

  if (options.print) {
    const printOpts = options.print;
    const caption = printLabel(printOpts.name, dateCaption(checked.value.moment), checked.value.changes.length + checked.value.tiles.length);
    if (printOpts.design === 'qr') {
      const link = qrLinkFor(checked.value, printOpts.base);
      if (!link.ok) return link;
      const printed = print({ w: picture.width, h: picture.height, data: picture.data }, {
        design: 'qr', name: caption, link: link.value,
      });
      if (!printed.ok) return printed;
      picture = { width: printed.value.w, height: printed.value.h, data: printed.value.data };
    } else {
      if (!record) return failed({ kind: 'strip', message: 'A printed strip needs a camera view in the save' });
      const layers = layersOf(record);
      if (!layers.ok) return layers;
      const printed = print({ w: picture.width, h: picture.height, data: picture.data }, {
        design: printOpts.design, name: caption, core: layers.value.core,
      });
      if (!printed.ok) return printed;
      picture = { width: printed.value.w, height: printed.value.h, data: printed.value.data };
    }
  }

  const extra = parts
    .filter(part => !['IHDR', 'IDAT', 'IEND', 'sRGB'].includes(part.kind)
      && !(hidden && (isKeywordChunk(file, part, PLACE_WORD) || isKeywordChunk(file, part, SAVE_WORD))))
    .map(part => file.subarray(part.at, part.end));

  if (hidden) {
    const saved = saveChunk(checked.value);
    if (!saved.ok) return saved;
    extra.push(saved.value);
    if (record) {
      const place = placeChunk(record);
      if (place.ok) {
        extra.push(place.value);
        const marked = mark(picture, record);
        if (!marked.ok) return marked;
        picture = marked.value;
      }
    }
  }

  return encodePng(picture, extra, parts.some(part => part.kind === 'sRGB'));
}

function readPrintedDoor(picture: Picture): DoorReading | null {
  if (picture.width * picture.height > MAX_PIXELS) return null;
  const lum = grey(picture.data, picture.width, picture.height);
  if (!lum.ok) return null;
  const stripCore = readStrip(lum.value);
  if (stripCore) {
    const got = fromLayers({ core: stripCore });
    if (got) return { save: saveFromPlace(got.record), from: 'print', missing: got.missing };
  }
  const qrText = readQr(lum.value);
  if (qrText !== null) {
    const linked = readDoorLink(qrText);
    if (linked.ok) return { save: linked.value.save, from: 'print', missing: linked.value.missing };
  }
  return null;
}

function readAlphaDoor(picture: Picture): DoorReading | null {
  const clear = readAlpha(picture.data, picture.width, picture.height);
  const placed = clear && readPlace(clear);
  return placed ? { save: saveFromPlace(placed.record), from: 'transparency', missing: placed.missing } : null;
}

function readColoursDoor(picture: Picture, options: ReadOptions): DoorReading | null {
  const found = readHidden(picture.data, picture.width, picture.height, options);
  const got = found && fromLayers(found);
  return got ? { save: saveFromPlace(got.record), from: 'colours', missing: got.missing } : null;
}

export async function readDoor(
  file: Uint8Array,
  decode?: (file: Uint8Array) => Promise<Picture | null>,
  options: ReadOptions = {},
): Promise<Result<DoorReading, DoorFault>> {
  if (file.length > MOST_FILE) return failed({ kind: 'not-a-picture', message: 'The file is too large to read' });
  const saved = readSaveText(file);
  if (saved) return succeeded({ save: saved, from: 'save-text', missing: [] });
  const placed = readText(file);
  if (placed) return succeeded({ save: saveFromPlace(placed.record), from: 'text', missing: placed.missing });
  const picture = await decodePng(file) ?? (decode ? await decode(file) : null);
  if (!picture) return failed({ kind: 'not-a-picture', message: 'The file could not be decoded as a picture' });
  const alpha = readAlphaDoor(picture);
  if (alpha) return succeeded(alpha);
  const printed = readPrintedDoor(picture);
  if (printed && !printed.missing.length) return succeeded(printed);
  const colours = readColoursDoor(picture, options);
  if (colours) return succeeded(colours);
  if (printed) return succeeded(printed);
  return failed({ kind: 'no-door', message: 'No Almagest place or save was found in this picture' });
}

export interface DoorLayerReport {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly bytes: number;
  readonly tilePeriodPx: number;
  readonly channels: {
    readonly saveText: boolean;
    readonly placeText: boolean;
    readonly transparency: boolean;
    readonly colours: boolean;
    readonly print: boolean;
  };
  readonly recoveredFrom: DoorSource | null;
  readonly missing: readonly Missing[];
}

export async function inspectDoorLayers(
  file: Uint8Array,
  decode?: (file: Uint8Array) => Promise<Picture | null>,
  options: { readonly colours?: boolean } = {},
): Promise<Result<DoorLayerReport, DoorFault>> {
  if (file.length > MOST_FILE) return failed({ kind: 'not-a-picture', message: 'The file is too large to read' });
  const saveText = readSaveText(file);
  const placeText = readText(file);
  const picture = await decodePng(file) ?? (decode ? await decode(file) : null);
  if (!picture) return failed({ kind: 'not-a-picture', message: 'The file could not be decoded as a picture' });
  const alpha = readAlphaDoor(picture);
  const printed = readPrintedDoor(picture);
  const colours = options.colours ? readColoursDoor(picture, { effort: 0 }) : null;
  const recoveredFrom: DoorSource | null = saveText ? 'save-text' : placeText ? 'text' : alpha ? 'transparency' : colours ? 'colours' : printed ? 'print' : null;
  const missing: readonly Missing[] = saveText ? [] : placeText ? placeText.missing : alpha ? alpha.missing : colours ? colours.missing : printed ? printed.missing : [];
  return succeeded({
    widthPx: picture.width,
    heightPx: picture.height,
    bytes: file.length,
    tilePeriodPx: tileSize(picture.width, picture.height),
    channels: {
      saveText: !!saveText,
      placeText: !!placeText,
      transparency: !!alpha,
      colours: !!colours,
      print: !!printed,
    },
    recoveredFrom,
    missing,
  });
}
