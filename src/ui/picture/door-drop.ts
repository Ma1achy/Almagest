import { howText } from '../../app/settings';
import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import { readDoor, readDoorLink, type DoorSource } from '../../names/picture/doors/codec';
import { addressFromSave, dateCaption, placeToCamera } from '../../names/picture/doors/save-place';
import { SIGN, type Picture } from '../../names/picture/png';
import type { Missing } from '../../names/place';
import { saveFromJson, type UniverseSave } from '../../names/saving/write';
import type { Visit } from '../../session/plug/contract';
import type { SavedWorldView } from '../../session/world-face';
import type { AnswerFault } from '../../universe/address/faces';
import { commonIn } from '../../universe/common';

export interface DroppedFileInput {
  readonly name: string;
  bytes(): Promise<Uint8Array>;
  text(): Promise<string>;
}

export type OpenedDoorFile =
  | { readonly kind: 'picture'; readonly save: UniverseSave; readonly from: DoorSource; readonly missing: readonly Missing[] }
  | { readonly kind: 'link'; readonly save: UniverseSave; readonly from: 'save-link' | 'place-link'; readonly missing: readonly Missing[] }
  | { readonly kind: 'save'; readonly save: UniverseSave; readonly text: string; readonly from: 'json'; readonly missing: readonly Missing[] };

export type DoorDropFault =
  | { readonly kind: 'read-failed'; readonly message: string }
  | { readonly kind: 'unrecognized'; readonly message: string };

const IMAGE_EXT = /\.(?:png|jpe?g|webp)$/i;
const hasPngSign = (bytes: Uint8Array) => bytes.length >= 8 && SIGN.every((byte, index) => bytes[index] === byte);

export async function openDroppedFile(
  file: DroppedFileInput,
  decode?: (bytes: Uint8Array) => Promise<Picture | null>,
): Promise<Result<OpenedDoorFile, DoorDropFault>> {
  const bytesResult = await attemptAsync(() => file.bytes(), () => ({ kind: 'read-failed' as const, message: 'Could not read the dropped file' }));
  if (!bytesResult.ok) return bytesResult;
  const bytes = bytesResult.value;

  if (hasPngSign(bytes) || IMAGE_EXT.test(file.name)) {
    const read = await readDoor(bytes, decode);
    if (read.ok) return succeeded({ kind: 'picture', save: read.value.save, from: read.value.from, missing: read.value.missing });
    return failed({ kind: 'unrecognized', message: read.error.message });
  }

  const textResult = await attemptAsync(() => file.text(), () => ({ kind: 'read-failed' as const, message: 'Could not read the file text' }));
  if (!textResult.ok) return textResult;
  const text = textResult.value.trim();

  if (text.includes('#save=') || text.includes('#at=')) {
    const linked = readDoorLink(text);
    if (linked.ok) return succeeded({ kind: 'link', save: linked.value.save, from: linked.value.from, missing: linked.value.missing });
  }

  const jsonSave = saveFromJson(text);
  if (jsonSave) return succeeded({ kind: 'save', save: jsonSave, text, from: 'json', missing: [] });

  const fallback = await readDoor(bytes, decode);
  if (fallback.ok) return succeeded({ kind: 'picture', save: fallback.value.save, from: fallback.value.from, missing: fallback.value.missing });
  return failed({ kind: 'unrecognized', message: 'This file is neither an Almagest picture, link nor universe save' });
}

export function savedWorldViewFromDoor(save: UniverseSave, widthPx: number, heightPx: number, whenMs: number): SavedWorldView {
  const place = addressFromSave(save);
  const query = new URLSearchParams({
    seed: String(save.seed),
    at: place,
    time: String(save.moment),
  });
  if (save.view) {
    const cam = placeToCamera(save.view.camera, widthPx, heightPx);
    const held = {
      mode: cam.mode,
      azDeg: cam.azDeg,
      inclDeg: cam.inclDeg,
      paDeg: cam.paDeg,
      orbitDistance: cam.orbitDistance,
      zoom: cam.zoom,
      panGal: cam.panGal,
      flyPos: cam.flyPos,
      flyQuat: cam.flyQuat,
      fovYDeg: cam.fovYDeg,
      flySpeed: cam.flySpeed,
    };
    query.set('eye', JSON.stringify({ camera: held }));
  }
  const laws = howText(commonIn(save));
  if (laws) query.set('how', laws);
  if (save.start && save.start !== 'spiral') query.set('start', save.start);
  return {
    hash: query.toString(),
    universe: save.seed,
    moment: String(save.moment),
    name: save.name || place,
    when: whenMs,
    ...(save.changes.length ? { changes: save.changes } : {}),
  };
}

export interface AppliedDoor {
  readonly place: string;
  readonly seed: number;
  readonly moment: bigint;
  readonly date: string;
  readonly appliedChanges: number;
  readonly refusedChanges: number;
}

export async function applyDoorSave(save: UniverseSave, visit: Visit): Promise<Result<AppliedDoor, AnswerFault>> {
  const place = addressFromSave(save);
  const went = await visit.go(place);
  if (!went.ok) return went;
  visit.setMoment(save.moment);
  if (save.view) {
    const current = visit.camera();
    visit.look(placeToCamera(save.view.camera, current.width, current.height));
  }
  let appliedChanges = 0, refusedChanges = 0;
  for (const record of save.changes) {
    if (record.op !== 'set' || record.value === undefined) continue;
    const changed = await visit.change(place, record.field, record.value);
    if (changed.ok) appliedChanges++; else refusedChanges++;
  }
  return succeeded({
    place,
    seed: save.seed,
    moment: save.moment,
    date: dateCaption(save.moment),
    appliedChanges,
    refusedChanges,
  });
}
