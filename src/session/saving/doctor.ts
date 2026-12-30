import { isUniverse } from '../../core/random/universe';
import { RECIPE_VERSION } from '../../makers/shared/records/form';
import { addressKey, galaxyAddrKey } from '../../names/change/address';
import { UniverseChanges } from '../../names/change/updates';
import { buildSave, packSave, readSaveHash, saveHash, saveToJson } from '../../names/saving/write';
import type { Take } from '../../universe/address/faces';
import { HOME } from '../../universe/address/home';
import { placeKey } from '../../universe/address/place-key';
import type { Sight } from '../../universe/time/sight';
import type { DoctorAsk, DoctorLine } from '../plug/cards';
import { designsInStore, saveDesign } from './designs';
import { applyGroundEdit } from './ground-edit';
import { openSavedChanges } from './history';
import { routesInStore, saveRoute } from './routes';
import { saveSight, sightInStore } from './sight';

const CHECK_STAR = { seed: 101, at: [0, 0, 0] as [number, number, number], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] as [number, number, number, number, number] };

export async function savingDoctor(ask: DoctorAsk, take?: Take): Promise<DoctorLine> {
  if (!isUniverse(ask.seed)) {
    return { of: 'saves and changes', state: 'fails', says: `invalid universe seed ${ask.seed}`, next: 'changes' };
  }
  const store = new UniverseChanges({ seed: ask.seed, recipe: ask.how });
  store.clock = () => ask.moment;
  const body = { galaxy: HOME, star: CHECK_STAR, body: 'A1' };
  const tileAddress = { ...body, ground: { face: 0, level: 0, i: 0, j: 0 } };
  const sight: Sight = { mode: 'light-stopped', stoppedAt: { moment: ask.moment, place: { cell: [1, 0, 0], offset: [0.5, 0, 0] } } };
  const savedSight = saveSight(store, HOME, sight);
  const editedGround = applyGroundEdit(store, tileAddress, [{ x: 1, y: 1, deltaM: 2.5 }]);
  const savedRoute = saveRoute(store, { id: 'check', from: body, to: addressKey({ ...body, body: 'A2' }), mode: 'burn', departMoment: ask.moment, pushMps2: 9.81 });
  const savedDesign = saveDesign(store, {
    id: 'check', name: 'Check Variant', address: body,
    recipe: { v: RECIPE_VERSION, base: 'building:alpine-loft', lent: [], numbers: { width: 8 }, choices: {} },
  });
  if (!savedSight.ok || !editedGround.ok || !savedRoute.ok || !savedDesign.ok) {
    return { of: 'saves and changes', state: 'fails', says: 'failed to write check records', next: 'changes' };
  }
  const save = buildSave({ changes: store, moment: ask.moment });
  const packed = packSave(save), link = saveHash(save), json = saveToJson(save);
  const fromLink = readSaveHash(link), opened = fromLink && openSavedChanges(fromLink), fromJson = openSavedChanges(json);
  if (!opened?.ok || !fromJson.ok) {
    return { of: 'saves and changes', state: 'fails', says: 'save round-trip failed to open', next: 'changes' };
  }
  const roundSight = sightInStore(opened.value.changes, HOME);
  const roundRoutes = routesInStore(opened.value.changes);
  const roundDesigns = designsInStore(opened.value.changes);
  if (!roundSight.ok || roundSight.value.mode !== 'light-stopped' || !roundRoutes.ok || roundRoutes.value.length !== 1 || !roundDesigns.ok || roundDesigns.value.length !== 1) {
    return { of: 'saves and changes', state: 'fails', says: 'round-trip lost sight, route or design', next: 'changes' };
  }
  let undone = 0;
  while (opened.value.changes.undo()) undone++;
  const left = opened.value.changes.folded();
  if (undone !== 4 || left.changes.length || left.tiles.length) {
    return { of: 'saves and changes', state: 'fails', says: `step-by-step undo left ${left.changes.length + left.tiles.length} items after ${undone} steps`, next: 'changes' };
  }

  let faceNote = 'face not checked';
  if (take) {
    const face = await take('changes');
    if (!face.ok) return { of: 'saves and changes', state: 'late', says: `changes face is ${face.error.kind}`, next: 'changes' };
    const place = ask.address || placeKey({ galaxy: galaxyAddrKey(HOME) });
    const answer = await face.value.of({ address: place, moment: ask.moment });
    if (!answer.ok) return { of: 'saves and changes', state: 'fails', says: `changes face fault at ${place}: ${answer.error.kind}`, next: 'changes' };
    faceNote = `${answer.value.records.length} records at ${place}`;
  }
  return {
    of: 'saves and changes',
    state: 'healthy',
    says: `seed ${ask.seed}, ${packed.byteLength} B packed, ${link.length} chars link, 4/4 undo ok, ${faceNote}`,
    next: 'changes',
  };
}
