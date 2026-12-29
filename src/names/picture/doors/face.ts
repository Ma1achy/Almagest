import { isUniverse } from '../../../core/random/universe';
import { failed, succeeded, type Result } from '../../../core/result';
import type { CameraState } from '../../../engine/render/camera/flight/state';
import type { DoctorLine } from '../../../session/plug/cards';
import type { Answer, AnswerFault, Face, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { HOME } from '../../../universe/address/home';
import { placeKey, placeParts, WHOLE_UNIVERSE } from '../../../universe/address/place-key';
import { commonIn, setCommon, type Common, type Settings } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import type { ChangeRecord } from '../../change/record';
import { layersOf } from '../../place';
import { WORLD } from '../../place/description/text';
import type { GroundTileDiff } from '../../place/ground-tile';
import { galaxyKey } from '../../place/where';
import { SAVE_FORMAT } from '../../saving/format';
import type { SaveView, UniverseSave } from '../../saving/write';
import type { Doors, PrintDoor } from '../gives';
import { doorLink, markDoor, readDoor, readDoorLink, type DoorFault } from './codec';
import { addressFromSave, cameraToPlace, placeFromSave, sceneFromAddress } from './save-place';

export type FaceAvailability = 'ready' | 'not in yet' | 'off' | 'unavailable';

export interface PlaceDoorBuild {
  readonly save: UniverseSave;
  readonly place: string;
  readonly changesState: FaceAvailability;
  readonly factsState: FaceAvailability;
}

function toAnswerFault(fault: DoorFault, place: string): AnswerFault {
  if (fault.kind === 'no-door') return { kind: 'nothing-there', address: place, what: 'door in picture' };
  return { kind: 'outside-law', law: 'doors', says: fault.message };
}

function availabilityOf(fault: AnswerFault): FaceAvailability {
  if (fault.kind === 'not-in-yet' || fault.kind === 'part-not-in-yet') return 'not in yet';
  if (fault.kind === 'off') return 'off';
  return 'unavailable';
}

export function canonicalPlace(address: string | null | undefined): Result<string, AnswerFault> {
  if (!address || address === WHOLE_UNIVERSE) return succeeded(placeKey({ galaxy: galaxyKey(HOME) }));
  const parsed = placeParts(address);
  if (!parsed.ok) return failed({ kind: 'nothing-there', address, what: 'place' });
  return succeeded(address);
}

export async function saveForPlace(
  take: Take,
  universe: UniverseAsked,
  asked: PlaceAsked,
  options: { readonly camera?: CameraState; readonly name?: string } = {},
): Promise<Result<PlaceDoorBuild, AnswerFault>> {
  const checkedPlace = canonicalPlace(asked.address);
  if (!checkedPlace.ok) return checkedPlace;
  const place = checkedPlace.value;
  const parsed = placeParts(place);

  let changesState: FaceAvailability = 'not in yet';
  const changes: ChangeRecord[] = [];
  const tiles: GroundTileDiff[] = [];
  const changesFace = await take('changes');
  if (changesFace.ok) {
    const answer = await changesFace.value.of({ address: place, moment: asked.moment });
    if (answer.ok) {
      changesState = 'ready';
      changes.push(...answer.value.records);
      const ground = parsed.ok ? parsed.value.ground : undefined;
      if (ground) {
        const tile = answer.value.tile(ground.face, ground.level, ground.i, ground.j);
        if (tile) tiles.push(tile);
      }
    } else changesState = availabilityOf(answer.error);
  } else changesState = availabilityOf(changesFace.error);

  let factsState: FaceAvailability = 'not in yet';
  let name = options.name?.trim() || undefined;
  const factsFace = await take('facts');
  if (factsFace.ok) {
    const answer = await factsFace.value.of({ address: place, moment: asked.moment });
    if (answer.ok) {
      factsState = 'ready';
      if (!name) name = answer.value.name.name || answer.value.name.full;
    } else factsState = availabilityOf(answer.error);
  } else factsState = availabilityOf(factsFace.error);

  const settings: Settings = {};
  setCommon(settings, commonIn(universe.how));
  const about = parsed.ok ? parsed.value.body : undefined;
  const view: SaveView | undefined = options.camera ? {
    scene: sceneFromAddress(place),
    camera: cameraToPlace(options.camera, about),
    state: place,
  } : undefined;

  const save: UniverseSave = {
    format: SAVE_FORMAT,
    world: WORLD,
    seed: universe.seed,
    moment: asked.moment,
    ...settings,
    ...(name ? { name: name.slice(0, 40) } : {}),
    ...(view ? { view } : {}),
    changes,
    tiles,
  };
  return succeeded({ save, place, changesState, factsState });
}

export function doorsFace(_take: Take, _universe: UniverseAsked): Face<Doors> {
  return {
    async of(asked): Promise<Answer<Doors>> {
      const checked = canonicalPlace(asked.address);
      if (!checked.ok) return checked;
      const place = checked.value;
      const doors: Doors = {
        place,
        async into(file: Uint8Array, save: UniverseSave): Promise<Answer<Uint8Array>> {
          const marked = await markDoor(file, save);
          return marked.ok ? marked : failed(toAnswerFault(marked.error, place));
        },
        async from(file: Uint8Array): Promise<Answer<UniverseSave>> {
          const read = await readDoor(file);
          return read.ok ? succeeded(read.value.save) : failed(toAnswerFault(read.error, place));
        },
        async print(file: Uint8Array, save: UniverseSave, options: PrintDoor): Promise<Answer<Uint8Array>> {
          const printed = await markDoor(file, save, { hidden: options.hidden ?? true, print: options });
          return printed.ok ? printed : failed(toAnswerFault(printed.error, place));
        },
        link(save: UniverseSave, options?: { readonly base?: string; readonly mode?: 'whole' | 'core' }): Answer<string> {
          const linked = doorLink(save, options);
          return linked.ok ? linked : failed(toAnswerFault(linked.error, place));
        },
        fromLink(text: string): Answer<UniverseSave> {
          const read = readDoorLink(text);
          return read.ok ? succeeded(read.value.save) : failed(toAnswerFault(read.error, place));
        },
      };
      return succeeded(doors);
    },
  };
}

export function doorsDoctor(ask: { readonly seed: number; readonly address: string | null; readonly moment: Moment; readonly how: Common }): DoctorLine {
  if (!isUniverse(ask.seed)) {
    return { of: 'doors', state: 'fails', says: `invalid universe seed ${ask.seed}`, next: 'picture check' };
  }
  const checkedPlace = canonicalPlace(ask.address);
  if (!checkedPlace.ok) {
    return { of: 'doors', state: 'fails', says: `place address cannot be packed: ${ask.address}`, next: 'picture check' };
  }
  const settings: Settings = {};
  setCommon(settings, commonIn(ask.how));
  const sampleSave: UniverseSave = {
    format: SAVE_FORMAT,
    world: WORLD,
    seed: ask.seed,
    moment: ask.moment,
    ...settings,
    view: {
      scene: sceneFromAddress(checkedPlace.value),
      camera: { offset: [0, 0, 1], turn: [0, 0, 0, 1], fov: 45, mode: 'fly' },
      state: checkedPlace.value,
    },
    changes: [],
    tiles: [],
  };
  const linked = doorLink(sampleSave);
  if (!linked.ok) return { of: 'doors', state: 'fails', says: linked.error.message, next: 'picture check' };
  const back = readDoorLink(linked.value);
  if (!back.ok) return { of: 'doors', state: 'fails', says: back.error.message, next: 'picture check' };
  const record = placeFromSave(back.value.save);
  const layers = record && layersOf(record);
  if (!layers || !layers.ok) {
    return { of: 'doors', state: 'fails', says: layers ? layers.error.message : 'could not build place record', next: 'picture check' };
  }
  const same = back.value.save.seed === ask.seed
    && back.value.save.moment === ask.moment
    && addressFromSave(back.value.save) === checkedPlace.value;
  if (!same) return { of: 'doors', state: 'fails', says: 'link round-trip altered seed, date or place', next: 'picture check' };
  return {
    of: 'doors',
    state: 'healthy',
    says: `seed ${ask.seed}, link ${linked.value.length} chars, core ${layers.value.core.length} B`,
    next: 'picture check',
  };
}
