import { failed, succeeded, type Result } from '../../../core/result';
import { lightLeft } from '../../../engine/render/picture/missed-light';
import { defaultCamera } from '../../../engine/render/camera/flight/state';
import type { VerbAsk, VerbFault } from '../../../session/plug/contract';
import { seconds } from '../../../universe/time/clock';
import { DESIGNS, OFFERED, type Design } from '../../print/index';
import type { UniverseSave } from '../../saving/write';
import type { AlbumEntry, PictureVisit } from '../gives';
import { MOST_FILE, MOST_PIXELS } from '../index';
import { decodePng, encodePng } from '../png';
import { tileSize } from '../read/mark';
import { doorLink, inspectDoorLayers, readDoor, readDoorLink } from './codec';
import { canonicalPlace, doorsDoctor, saveForPlace } from './face';
import { drawMarksOverlay } from './overlay';
import { addressFromSave, dateCaption, decodeBase64, encodeBase64 } from './save-place';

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

const pictureVisit = (ask: VerbAsk): Result<PictureVisit, VerbFault> => ask.visit?.pictures
  ? succeeded(ask.visit.pictures) : failed({ kind: 'part-not-in-yet', what: 'taking or opening pictures on this visit' });

const pictureFault = ({ message }: { message: string }): Result<never, Extract<VerbFault, { kind: 'outside-law' }>> => failed({ kind: 'outside-law', law: 'Pictures', says: message });

async function openDoors(ask: VerbAsk, save: UniverseSave) {
  const doors = await ask.take('doors');
  return doors.ok ? doors.value.of({ address: addressFromSave(save), moment: save.moment }) : doors;
}

async function buildCurrentSave(ask: VerbAsk, name?: string) {
  const camera = ask.visit?.camera() ?? defaultCamera(DEFAULT_WIDTH_PX, DEFAULT_HEIGHT_PX);
  return saveForPlace(ask.take, { seed: ask.seed, how: ask.how }, { address: ask.address ?? '', moment: ask.moment }, { camera, name });
}

function summarizeEntry({ pngBase64: _png, ...item }: AlbumEntry) {
  return item;
}

async function takePicture(ask: VerbAsk, nameArg: string | undefined, printRequired: boolean): Promise<Result<unknown, VerbFault>> {
  const visit = pictureVisit(ask);
  if (!visit.ok) return visit;
  const design = parseDesign(ask.flags.design ?? (printRequired ? 'edge' : undefined));
  if (!design.ok) return design;
  const hidden = parseHidden(ask.flags.hidden);
  if (!hidden.ok) return hidden;
  const captured = await visit.value.capture();
  if (!captured.ok) return pictureFault(captured.error);
  const { save, png, widthPx, heightPx } = captured.value;
  if (ask.flags.size) {
    const size = parseSize(ask.flags.size);
    if (!size.ok) return size;
    if (widthPx !== size.value.widthPx || heightPx !== size.value.heightPx)
      return failed({ kind: 'usage', say: 'Set the visit size before taking its picture' });
  }
  const doors = await openDoors(ask, save);
  if (!doors.ok) return doors;
  const place = addressFromSave(save), name = nameArg?.trim() || save.name || place, base = ask.flags.base ?? '';
  const marked = design.value
    ? await doors.value.print(png, save, { design: design.value, name, base, hidden: hidden.value })
    : await doors.value.into(png, save);
  if (!marked.ok) return marked;
  const linked = doors.value.link(save, { base });
  if (!linked.ok) return linked;
  const form = await decodePng(marked.value);
  if (!form) return failed({ kind: 'outside-law', law: 'Pictures', says: 'The marked picture could not be read' });
  const entry = {
    name, place, seed: save.seed, moment: String(save.moment), date: dateCaption(save.moment),
    changesCount: save.changes.length + save.tiles.length, widthPx: form.width, heightPx: form.height,
    whenMs: visit.value.nowMs(), link: linked.value, design: design.value, pngBase64: encodeBase64(marked.value),
  };
  const info = { seconds: seconds(save.moment), bytes: marked.value.length };
  if (printRequired) {
    const verified = await readDoor(marked.value);
    if (!verified.ok) return pictureFault(verified.error);
    return succeeded({ ...entry, ...info, readable: true, from: verified.value.from });
  }
  const added = visit.value.album.add(entry);
  return added.ok ? succeeded({ ...added.value, ...info }) : pictureFault(added.error);
}

async function openPicture(ask: VerbAsk, input: string): Promise<Result<unknown, VerbFault>> {
  const visit = pictureVisit(ask);
  if (!visit.ok) return visit;
  const byNumber = /^[1-9]\d*$/.test(input);
  const album = visit.value.album;
  let save: UniverseSave;
  let from: string;
  let missing: readonly string[];

  if (byNumber) {
    const bytes = album.pngOf(Number(input));
    if (!bytes.ok) return pictureFault(bytes.error);
    const read = await readDoor(bytes.value);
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

  const opened = await visit.value.open(save);
  if (!opened.ok) return pictureFault(opened.error);
  const changesCount = save.changes.length + save.tiles.length;
  return succeeded({
    opened: true, from, missing, place: addressFromSave(save), seed: save.seed,
    moment: String(save.moment), seconds: seconds(save.moment), date: dateCaption(save.moment),
    camera: save.view?.camera ?? null,
    changesCount,
  });
}

function albumAction(album: PictureVisit['album'], args: readonly string[]): Result<unknown, VerbFault> {
  const [sub = 'list', idText, ...rest] = args;
  if (sub === 'list') return succeeded({ count: album.list.length, pictures: album.list.map(summarizeEntry) });
  const id = Number(idText);
  if (!Number.isInteger(id) || id < 1) return failed({ kind: 'usage', say: 'Give a picture number from picture album list' });
  if (sub === 'show') {
    const item = album.of(id);
    return item ? succeeded({ ...item }) : failed({ kind: 'usage', say: `No picture ${id} in the album` });
  }
  if (sub === 'link') {
    const item = album.of(id);
    return item ? succeeded({ id: item.id, name: item.name, link: item.link }) : failed({ kind: 'usage', say: `No picture ${id} in the album` });
  }
  if (sub === 'rename') {
    const updated = album.rename(id, rest.join(' '));
    return updated.ok ? succeeded(summarizeEntry(updated.value)) : pictureFault(updated.error);
  }
  if (sub === 'delete') {
    const dropped = album.drop(id);
    return dropped.ok ? succeeded({ deleted: id }) : pictureFault(dropped.error);
  }
  return failed({ kind: 'usage', say: 'Use picture album [list|show|rename|delete|link] [number]' });
}

async function resolveBytes(ask: VerbAsk, input: string | undefined): Promise<Result<Uint8Array, VerbFault>> {
  if (input && !/^[1-9]\d*$/.test(input)) {
    const decoded = decodeBase64(input);
    return decoded.ok ? decoded : pictureFault(decoded.error);
  }
  const visit = pictureVisit(ask);
  if (!visit.ok) return visit;
  if (input) {
    const png = visit.value.album.pngOf(Number(input));
    return png.ok ? png : pictureFault(png.error);
  }
  const captured = await visit.value.capture();
  if (!captured.ok) return pictureFault(captured.error);
  const { png, save } = captured.value, doors = await openDoors(ask, save);
  return doors.ok ? doors.value.into(png, save) : doors;
}

export async function pictureAsked(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action = 'status', ...rest] = ask.args;

  if (action === 'status') {
    const built = await buildCurrentSave(ask);
    if (!built.ok) return built;
    const doctor = doorsDoctor({ seed: ask.seed, address: ask.address, moment: ask.moment, how: ask.how });
    return succeeded({
      lightLeft: ask.live && lightLeft(ask.live.numbers()),
      place: built.value.place, seed: ask.seed, moment: String(ask.moment), seconds: seconds(ask.moment),
      date: dateCaption(ask.moment), changesCount: built.value.save.changes.length + built.value.save.tiles.length,
      changesState: built.value.changesState, factsState: built.value.factsState,
      albumCount: ask.visit?.pictures?.album.list.length ?? 0, designs: OFFERED, maxPixels: MOST_PIXELS, maxFileBytes: MOST_FILE,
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
  if (action === 'album') {
    const visit = pictureVisit(ask);
    return visit.ok ? albumAction(visit.value.album, rest) : visit;
  }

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
