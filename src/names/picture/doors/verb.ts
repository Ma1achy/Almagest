import { failed, succeeded, type Result } from '../../../core/result';
import { defaultCamera } from '../../../engine/render/camera/flight/state';
import type { VerbAsk, VerbFault } from '../../../session/plug/contract';
import { seconds } from '../../../universe/time/clock';
import { DESIGNS, OFFERED, type Design } from '../../print/index';
import type { UniverseSave } from '../../saving/write';
import { chance } from '../bits';
import type { Doors } from '../gives';
import { MOST_FILE, MOST_PIXELS } from '../index';
import { decodePng, encodePng, type Picture } from '../png';
import { tileSize } from '../read/mark';
import { doorLink, inspectDoorLayers, readDoor, readDoorLink } from './codec';
import { canonicalPlace, doorsDoctor, doorsFace, saveForPlace } from './face';
import { drawMarksOverlay } from './overlay';
import { addressFromSave, dateCaption, decodeBase64, encodeBase64, placeToCamera } from './save-place';

export interface SessionAlbumItem {
  readonly id: number;
  name: string;
  readonly place: string;
  readonly seed: number;
  readonly moment: string;
  readonly date: string;
  readonly changesCount: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly bytes: number;
  readonly design: Design | null;
  readonly link: string;
  readonly png: Uint8Array;
}

class SessionAlbum {
  private nextId = 1;
  private readonly items = new Map<number, SessionAlbumItem>();

  add(item: Omit<SessionAlbumItem, 'id'>): SessionAlbumItem {
    const entry: SessionAlbumItem = { ...item, id: this.nextId++ };
    this.items.set(entry.id, entry);
    return entry;
  }
  all(): SessionAlbumItem[] { return [...this.items.values()].reverse(); }
  of(id: number): SessionAlbumItem | undefined { return this.items.get(id); }
  rename(id: number, name: string): SessionAlbumItem | null {
    const item = this.items.get(id);
    const trimmed = name.trim().slice(0, 40);
    if (!item || !trimmed) return null;
    item.name = trimmed;
    return item;
  }
  delete(id: number): boolean { return this.items.delete(id); }
  clear(): void { this.items.clear(); this.nextId = 1; }
}

const sessionAlbum = new SessionAlbum();
export function clearSessionAlbum(): void { sessionAlbum.clear(); }

const DEFAULT_WIDTH_PX = 320;
const DEFAULT_HEIGHT_PX = 240;

function parseSize(raw: string | undefined): Result<{ readonly widthPx: number; readonly heightPx: number }, VerbFault> {
  if (!raw) return succeeded({ widthPx: DEFAULT_WIDTH_PX, heightPx: DEFAULT_HEIGHT_PX });
  const match = /^([1-9]\d{0,4})x([1-9]\d{0,4})$/.exec(raw);
  if (!match) return failed({ kind: 'usage', say: 'Use --size WIDTHxHEIGHT in pixels' });
  const widthPx = Number(match[1]), heightPx = Number(match[2]);
  if (widthPx * heightPx > MOST_PIXELS) return failed({ kind: 'usage', say: `Picture size exceeds ${MOST_PIXELS} pixels` });
  return succeeded({ widthPx, heightPx });
}

function parseDesign(raw: string | undefined): Result<Design | undefined, VerbFault> {
  if (!raw) return succeeded(undefined);
  if (Object.hasOwn(DESIGNS, raw)) return succeeded(raw as Design);
  return failed({ kind: 'usage', say: `Choose --design from ${Object.keys(DESIGNS).join(', ')}` });
}

function parseHidden(raw: string | undefined): Result<boolean, VerbFault> {
  if (raw === undefined || raw === 'yes' || raw === 'true') return succeeded(true);
  if (raw === 'no' || raw === 'false') return succeeded(false);
  return failed({ kind: 'usage', say: 'Use --hidden yes or --hidden no' });
}

function seededCanvas(seed: number, moment: bigint, widthPx: number, heightPx: number): Picture {
  const data = new Uint8ClampedArray(widthPx * heightPx * 4);
  const next = chance((seed ^ Number(moment & 0xffffffffn)) >>> 0 || 1);
  for (let y = 0, i = 0; y < heightPx; y++) {
    for (let x = 0; x < widthPx; x++, i += 4) {
      const wave = 80 + 36 * Math.sin(x / 29) * Math.cos(y / 37) + (next() >>> 28);
      data[i] = Math.max(0, Math.min(255, Math.round(wave)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(wave * 0.94)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(wave * 0.86)));
      data[i + 3] = 255;
    }
  }
  return { width: widthPx, height: heightPx, data };
}

async function openDoors(ask: VerbAsk): Promise<Result<Doors, VerbFault>> {
  return doorsFace(ask.take, { seed: ask.seed, how: ask.how }).of({ address: ask.address ?? '', moment: ask.moment });
}

async function buildCurrentSave(ask: VerbAsk, name?: string) {
  const camera = ask.visit?.camera() ?? defaultCamera(DEFAULT_WIDTH_PX, DEFAULT_HEIGHT_PX);
  return saveForPlace(ask.take, { seed: ask.seed, how: ask.how }, { address: ask.address ?? '', moment: ask.moment }, { camera, name });
}

function summarizeEntry(item: SessionAlbumItem) {
  return {
    id: item.id, name: item.name, place: item.place, seed: item.seed, moment: item.moment, date: item.date,
    changesCount: item.changesCount, widthPx: item.widthPx, heightPx: item.heightPx, bytes: item.bytes,
    design: item.design, link: item.link,
  };
}

async function takePicture(ask: VerbAsk, nameArg: string | undefined, printRequired: boolean): Promise<Result<unknown, VerbFault>> {
  const size = parseSize(ask.flags.size);
  if (!size.ok) return size;
  const design = parseDesign(ask.flags.design ?? (printRequired ? 'edge' : undefined));
  if (!design.ok) return design;
  const hidden = parseHidden(ask.flags.hidden);
  if (!hidden.ok) return hidden;

  const built = await buildCurrentSave(ask, nameArg);
  if (!built.ok) return built;
  const doors = await openDoors(ask);
  if (!doors.ok) return doors;

  const rawPng = await encodePng(seededCanvas(ask.seed, ask.moment, size.value.widthPx, size.value.heightPx));
  if (!rawPng.ok) return failed({ kind: 'outside-law', law: 'doors', says: rawPng.error.message });

  const name = nameArg?.trim() || built.value.save.name || built.value.place;
  const base = ask.flags.base ?? '';
  const marked = design.value
    ? await doors.value.print(rawPng.value, built.value.save, { design: design.value, name, base, hidden: hidden.value })
    : await doors.value.into(rawPng.value, built.value.save);
  if (!marked.ok) return marked;

  const linked = doors.value.link(built.value.save, { base });
  if (!linked.ok) return linked;
  const decoded = await decodePng(marked.value);
  const widthPx = decoded?.width ?? size.value.widthPx;
  const heightPx = decoded?.height ?? size.value.heightPx;

  if (printRequired) {
    const verified = await readDoor(marked.value);
    return succeeded({
      design: design.value, name, place: built.value.place, seed: ask.seed, moment: String(ask.moment),
      seconds: seconds(ask.moment), date: dateCaption(ask.moment), widthPx, heightPx, bytes: marked.value.length,
      changesCount: built.value.save.changes.length + built.value.save.tiles.length,
      link: linked.value, readable: verified.ok, from: verified.ok ? verified.value.from : null,
      pngBase64: encodeBase64(marked.value),
    });
  }

  const entry = sessionAlbum.add({
    name, place: built.value.place, seed: ask.seed, moment: String(ask.moment), date: dateCaption(ask.moment),
    changesCount: built.value.save.changes.length + built.value.save.tiles.length,
    widthPx, heightPx, bytes: marked.value.length, design: design.value ?? null, link: linked.value, png: marked.value,
  });
  return succeeded({
    ...summarizeEntry(entry),
    seconds: seconds(ask.moment),
    changesState: built.value.changesState,
    factsState: built.value.factsState,
    pngBase64: encodeBase64(marked.value),
  });
}

async function applySaveToVisit(save: UniverseSave, ask: VerbAsk) {
  const place = addressFromSave(save);
  if (!ask.visit) return { opened: false, place, appliedChanges: 0, refusedChanges: 0 };
  const went = await ask.visit.go(place);
  if (!went.ok) return { opened: false, place, appliedChanges: 0, refusedChanges: 0, goError: went.error };
  ask.visit.setMoment(save.moment);
  if (save.view) {
    const nowCam = ask.visit.camera();
    ask.visit.look(placeToCamera(save.view.camera, nowCam.width, nowCam.height));
  }
  let appliedChanges = 0, refusedChanges = 0;
  for (const record of save.changes) {
    if (record.op !== 'set' || record.value === undefined) continue;
    const changed = ask.visit.change(place, record.field, record.value);
    if (changed.ok) appliedChanges++; else refusedChanges++;
  }
  return { opened: true, place, appliedChanges, refusedChanges };
}

async function openPicture(ask: VerbAsk, input: string): Promise<Result<unknown, VerbFault>> {
  const byNumber = /^[1-9]\d*$/.test(input) ? sessionAlbum.of(Number(input)) : undefined;
  let save: UniverseSave;
  let from: string;
  let missing: readonly string[];

  if (byNumber) {
    const read = await readDoor(byNumber.png);
    if (!read.ok) return failed({ kind: 'outside-law', law: 'doors', says: read.error.message });
    save = read.value.save; from = read.value.from; missing = read.value.missing;
  } else if (input.includes('#save=') || input.includes('#at=')) {
    const linked = readDoorLink(input);
    if (!linked.ok) return failed({ kind: 'usage', say: linked.error.message });
    save = linked.value.save; from = linked.value.from; missing = linked.value.missing;
  } else {
    const bytes = decodeBase64(input);
    if (!bytes.ok) return failed({ kind: 'usage', say: 'Give an album number, a #save=/#at= link, or a base64 PNG' });
    const read = await readDoor(bytes.value);
    if (!read.ok) return failed({ kind: 'outside-law', law: 'doors', says: read.error.message });
    save = read.value.save; from = read.value.from; missing = read.value.missing;
  }

  const applied = await applySaveToVisit(save, ask);
  if ('goError' in applied && applied.goError) return failed(applied.goError);
  return succeeded({
    opened: applied.opened, from, missing, place: applied.place, seed: save.seed,
    moment: String(save.moment), seconds: seconds(save.moment), date: dateCaption(save.moment),
    camera: save.view?.camera ?? null,
    changesCount: save.changes.length + save.tiles.length,
    appliedChanges: applied.appliedChanges,
    refusedChanges: applied.refusedChanges,
  });
}

function albumAction(args: readonly string[]): Result<unknown, VerbFault> {
  const [sub = 'list', idText, ...rest] = args;
  if (sub === 'list') return succeeded({ count: sessionAlbum.all().length, pictures: sessionAlbum.all().map(summarizeEntry) });
  const id = Number(idText);
  if (!Number.isInteger(id) || id < 1) return failed({ kind: 'usage', say: 'Give a picture number from picture album list' });
  if (sub === 'show') {
    const item = sessionAlbum.of(id);
    return item ? succeeded({ ...summarizeEntry(item), pngBase64: encodeBase64(item.png) }) : failed({ kind: 'usage', say: `No picture ${id} in the album` });
  }
  if (sub === 'link') {
    const item = sessionAlbum.of(id);
    return item ? succeeded({ id: item.id, name: item.name, link: item.link }) : failed({ kind: 'usage', say: `No picture ${id} in the album` });
  }
  if (sub === 'rename') {
    const updated = sessionAlbum.rename(id, rest.join(' '));
    return updated ? succeeded(summarizeEntry(updated)) : failed({ kind: 'usage', say: `Give a new name for picture ${id}` });
  }
  if (sub === 'delete') {
    return sessionAlbum.delete(id) ? succeeded({ deleted: id }) : failed({ kind: 'usage', say: `No picture ${id} in the album` });
  }
  return failed({ kind: 'usage', say: 'Use picture album [list|show|rename|delete|link] [number]' });
}

async function resolveBytes(ask: VerbAsk, input: string | undefined): Promise<Result<Uint8Array, VerbFault>> {
  if (input && /^[1-9]\d*$/.test(input)) {
    const item = sessionAlbum.of(Number(input));
    if (!item) return failed({ kind: 'usage', say: `No picture ${input} in the album` });
    return succeeded(item.png);
  }
  if (input) {
    const decoded = decodeBase64(input);
    return decoded.ok ? decoded : failed({ kind: 'usage', say: decoded.error.message });
  }
  const size = parseSize(ask.flags.size);
  if (!size.ok) return size;
  const built = await buildCurrentSave(ask);
  if (!built.ok) return built;
  const doors = await openDoors(ask);
  if (!doors.ok) return doors;
  const raw = await encodePng(seededCanvas(ask.seed, ask.moment, size.value.widthPx, size.value.heightPx));
  if (!raw.ok) return failed({ kind: 'outside-law', law: 'doors', says: raw.error.message });
  return doors.value.into(raw.value, built.value.save);
}

export async function pictureAsked(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action = 'status', ...rest] = ask.args;

  if (action === 'status') {
    const built = await buildCurrentSave(ask);
    if (!built.ok) return built;
    const doctor = doorsDoctor({ seed: ask.seed, address: ask.address, moment: ask.moment, how: ask.how });
    return succeeded({
      place: built.value.place, seed: ask.seed, moment: String(ask.moment), seconds: seconds(ask.moment),
      date: dateCaption(ask.moment), changesCount: built.value.save.changes.length + built.value.save.tiles.length,
      changesState: built.value.changesState, factsState: built.value.factsState,
      albumCount: sessionAlbum.all().length, designs: OFFERED, maxPixels: MOST_PIXELS, maxFileBytes: MOST_FILE,
      tilePeriodAtDefaultPx: tileSize(DEFAULT_WIDTH_PX, DEFAULT_HEIGHT_PX), doctor,
    });
  }

  if (action === 'link') {
    const mode = (rest[0] ?? ask.flags.mode ?? 'whole') as 'whole' | 'core';
    if (mode !== 'whole' && mode !== 'core') return failed({ kind: 'usage', say: 'Use picture link [whole|core]' });
    const built = await buildCurrentSave(ask);
    if (!built.ok) return built;
    const linked = doorLink(built.value.save, { base: ask.flags.base, mode });
    if (!linked.ok) return failed({ kind: 'outside-law', law: 'doors', says: linked.error.message });
    return succeeded({
      link: linked.value, chars: linked.value.length, mode, place: built.value.place, seed: ask.seed,
      moment: String(ask.moment), seconds: seconds(ask.moment), date: dateCaption(ask.moment),
      changesCount: built.value.save.changes.length + built.value.save.tiles.length,
      changesState: built.value.changesState, factsState: built.value.factsState,
    });
  }

  if (action === 'take') return takePicture(ask, rest.join(' ') || undefined, false);
  if (action === 'print') {
    const [first, ...nameParts] = rest;
    if (first && Object.hasOwn(DESIGNS, first)) {
      return takePicture({ ...ask, flags: { ...ask.flags, design: first } }, nameParts.join(' ') || undefined, true);
    }
    return takePicture(ask, rest.join(' ') || undefined, true);
  }
  if (action === 'open') {
    if (!rest[0]) return failed({ kind: 'usage', say: 'Use picture open NUMBER|LINK|PNG_BASE64' });
    return openPicture(ask, rest[0]);
  }
  if (action === 'album') return albumAction(rest);

  if (action === 'why') {
    if (rest[0] && (rest[0].includes('#save=') || rest[0].includes('#at='))) {
      const linked = readDoorLink(rest[0]);
      if (!linked.ok) return failed({ kind: 'usage', say: linked.error.message });
      return succeeded({
        from: linked.value.from, missing: linked.value.missing, place: addressFromSave(linked.value.save),
        seed: linked.value.save.seed, moment: String(linked.value.save.moment), date: dateCaption(linked.value.save.moment),
        changesCount: linked.value.save.changes.length + linked.value.save.tiles.length,
      });
    }
    const bytes = await resolveBytes(ask, rest[0]);
    if (!bytes.ok) return bytes;
    const report = await inspectDoorLayers(bytes.value);
    return report.ok ? report : failed({ kind: 'outside-law', law: 'doors', says: report.error.message });
  }

  if (action === 'check') {
    const doctor = doorsDoctor({ seed: ask.seed, address: ask.address, moment: ask.moment, how: ask.how });
    const bytes = await resolveBytes(ask, rest[0]);
    if (!bytes.ok) return bytes;
    const back = await readDoor(bytes.value);
    if (!back.ok) return failed({ kind: 'outside-law', law: 'doors', says: back.error.message });
    const place = canonicalPlace(ask.address);
    const expectedPlace = place.ok ? place.value : addressFromSave(back.value.save);
    return succeeded({
      doctor,
      bytes: bytes.value.length,
      from: back.value.from,
      missing: back.value.missing,
      seedMatch: back.value.save.seed === ask.seed,
      momentMatch: back.value.save.moment === ask.moment,
      addressMatch: addressFromSave(back.value.save) === expectedPlace,
    });
  }

  if (action === 'overlay') {
    const bytes = await resolveBytes(ask, rest[0]);
    if (!bytes.ok) return bytes;
    const decoded = await decodePng(bytes.value);
    if (!decoded) return failed({ kind: 'outside-law', law: 'doors', says: 'Could not decode PNG for overlay' });
    const overlaid = drawMarksOverlay(decoded);
    const encoded = await encodePng(overlaid.picture);
    if (!encoded.ok) return failed({ kind: 'outside-law', law: 'doors', says: encoded.error.message });
    return succeeded({
      widthPx: overlaid.picture.width, heightPx: overlaid.picture.height,
      tilePeriodPx: overlaid.tilePeriodPx, alphaBlocks: overlaid.alphaBlocks,
      targetsFound: overlaid.targetsFound, pngBase64: encodeBase64(encoded.value),
    });
  }

  return failed({ kind: 'usage', say: 'Use picture [status|take|open|album|link|print|why|check|overlay]' });
}
