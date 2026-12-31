import { attemptAsync, succeeded, unhandled } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, touches, type PlaceParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { places } from '../../../universe/systems/orbits/orbit';
import type { Moment } from '../../../universe/time/clock';
import { PHYSICS } from '../../../makers/life/star-life/constants';
import { PETROVA_FILTER } from '../../../makers/life/star-life/growth/filter';
import { catalogueHost } from '../../../makers/life/star-life/spread/catalogue-host';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';
import type { BodyScene } from '../../simulate/worlds/scene';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { OpenWorld, WorldAsk, WorldHost } from '../level/open-world';
import type { GroundBody } from '../level/system';
import type { Cell, WorldLevel } from '../level/world';
import { recordOfLived, systemRecordFromHost, type PetrovaSystemRecord } from './record';

export type StarLifeViewMode = 'petrova' | 'petrova-line-only' | 'light';

export interface StarLifeSpaceEntry {
  readonly record: PetrovaSystemRecord;
  readonly view: StarLifeViewMode;
  readonly starPositionM: Vec3;
  readonly moment: Moment;
}

export interface StarLifeSpace extends FlatSpace {
  readonly starLife?: StarLifeSpaceEntry[];
}

interface PendingStar {
  readonly address: string;
  readonly place: PlaceParts;
  readonly moment: Moment;
  used: boolean;
  stops: (() => void)[];
  answer?: Answer<PetrovaSystemRecord | null>;
}

interface StarLifeCell extends Cell {
  readonly body: GroundBody;
  readonly record?: PetrovaSystemRecord;
}

function viewModeOf(systemView: string | undefined, picture: boolean | undefined): StarLifeViewMode | null {
  if (systemView === 'star-life/petrova') return 'petrova';
  if (systemView === 'star-life/petrova-line-only') return 'petrova-line-only';
  if (picture) return 'light';
  return null;
}

function attachToSpace(out: FlatScene, frame: FlatSpace['frame'], entry: StarLifeSpaceEntry): void {
  const index = out.space(frame);
  const current = out.spaces[index]! as StarLifeSpace;
  const existing = current.starLife;
  if (existing) {
    if (existing.some(item => item.record.address === entry.record.address)) return;
    existing.push(entry);
    return;
  }
  const next: StarLifeSpace = { ...current, starLife: [entry] };
  out.spaces[index] = next;
}

function isBenignAbsence(error: AnswerFault): boolean {
  return error.kind === 'off' || error.kind === 'nothing-there';
}

export function starLifeWorld(host: WorldHost): OpenWorld {
  const pending = new Map<string, PendingStar>();
  const drawn = new Map<string, PetrovaSystemRecord>();
  const faults = new Set<string>();
  let changed = false;
  let lastAsk: WorldAsk | undefined;

  function forget(entry: PendingStar): void {
    pending.delete(entry.address);
    for (const stop of entry.stops) stop();
  }

  async function readStar(entry: PendingStar): Promise<Answer<PetrovaSystemRecord | null>> {
    const [living, ages, magnetism] = await Promise.all([
      host.take('star-life'),
      host.take('ages'),
      host.take('magnetism'),
    ]);
    if (!living.ok) return living;
    if (!ages.ok) return ages;
    if (!magnetism.ok) return magnetism;
    const onMove = (moved: readonly string[]) => {
      if (pending.get(entry.address) === entry && touches(moved, entry.address)) {
        forget(entry);
        changed = true;
        host.wake();
      }
    };
    if (pending.get(entry.address) === entry) {
      for (const face of [living.value, ages.value, magnetism.value]) {
        if (face.moved) entry.stops.push(face.moved(onMove));
      }
    }
    const asked: PlaceAsked = { address: entry.address, moment: entry.moment };
    const starOnlyKey = placeKey({ galaxy: entry.place.galaxy, star: entry.place.star });
    const [faceAns, hostAns, datedAns] = await Promise.all([
      living.value.of(asked),
      catalogueHost(ages.value, magnetism.value, asked, entry.place),
      ages.value.of({ address: starOnlyKey, moment: entry.moment }),
    ]);
    if (!faceAns.ok) return faceAns;
    if (!hostAns.ok) return hostAns;
    if (!hostAns.value) return succeeded(null);
    let orbitAngleAtEpochRad: number | undefined;
    if (datedAns.ok && datedAns.value.system && faceAns.value.sourceWorld && hostAns.value.starId) {
      const positions = places(datedAns.value.system.system, entry.moment);
      const starPos = positions.get(hostAns.value.starId);
      const quarryPos = positions.get(faceAns.value.sourceWorld.id);
      if (starPos && quarryPos) {
        orbitAngleAtEpochRad = Math.atan2(quarryPos[1] - starPos[1], quarryPos[0] - starPos[0]);
      }
    }
    const built = systemRecordFromHost({
      address: entry.address,
      host: hostAns.value,
      face: faceAns.value,
      orbitAngleAtEpochRad,
      epoch: entry.moment,
      lineFilter: PETROVA_FILTER,
    });
    if (!built.ok) {
      switch (built.error.kind) {
        case 'imagined-life-off':
        case 'no-active-arc':
          return succeeded(null);
        default:
          return unhandled(built.error);
      }
    }
    return succeeded(built.value);
  }

  async function load(entry: PendingStar): Promise<void> {
    const result = await attemptAsync(
      () => readStar(entry),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'star-life', why: String(why) }),
    );
    if (pending.get(entry.address) !== entry) return;
    entry.answer = result.ok ? result.value : result;
    changed = true;
    host.wake();
  }

  function requestEntry(address: string, place: PlaceParts, moment: Moment): PendingStar {
    let entry = pending.get(address);
    if (!entry) {
      entry = { address, place, moment, used: true, stops: [] };
      pending.set(address, entry);
      heard(load(entry), 'Star life at ' + address);
    }
    entry.used = true;
    if (entry.answer && !entry.answer.ok && !isBenignAbsence(entry.answer.error)) {
      faults.add(JSON.stringify(entry.answer.error));
    }
    return entry;
  }

  function attachScene(out: FlatScene, scene: BodyScene, mode: StarLifeViewMode, moment: Moment, fallbackGalaxy: string): void {
    const parentId = scene.frame.parent?.id;
    const galaxy = parentId && catalogueAddress(parentId).ok ? parentId : fallbackGalaxy;
    if (!scene.of || !galaxy) return;
    for (const sphere of scene.spheres) {
      if (sphere.albedo !== undefined || sphere.hole) continue;
      const place: PlaceParts = { galaxy, star: scene.of, body: sphere.id };
      const address = placeKey(place);
      const parsed = placeParts(address);
      if (!parsed.ok || !parsed.value.star) continue;
      const entry = sphere.life ? undefined : requestEntry(address, parsed.value, moment);
      const record = sphere.life ? recordOfLived(address, sphere.life) : entry?.answer?.ok ? entry.answer.value : null;
      if (!record) continue;
      const lineFilter = mode === 'petrova-line-only' ? { ...record.lineFilter, lineOnly: true } : record.lineFilter;
      const fullRecord = lineFilter === record.lineFilter ? record : { ...record, lineFilter };
      drawn.set(address, fullRecord);
      attachToSpace(out, scene.frame, {
        record: fullRecord,
        view: mode,
        starPositionM: [sphere.position[0], sphere.position[1], sphere.position[2]],
        moment,
      });
    }
  }

  return {
    roots: ['star-life'],
    begin(request) {
      changed = false;
      drawn.clear();
      faults.clear();
      const mode = viewModeOf(request.debug.system, request.picture);
      for (const entry of pending.values()) {
        if (!mode || !entry.used || request.time !== entry.moment) forget(entry);
        entry.used = false;
      }
    },
    news: () => changed,
    get late() {
      return [...pending.values()].filter(entry => entry.used && !entry.answer).map(entry => entry.address);
    },
    get faults() {
      return [...faults];
    },
    get held() {
      return { pending, drawn };
    },
    about: key => drawn.get(key),
    levels(ask): Record<string, WorldLevel<Cell>> {
      const mode = viewModeOf(ask.request.debug.system, ask.request.picture);
      lastAsk = mode ? ask : undefined;
      if (!mode) return {};
      const level: WorldLevel<StarLifeCell, Cell | GroundBody> = {
        *here(parent, eye) {
          if (!('sphere' in parent)) return;
          const body = parent as GroundBody;
          if (body.ring || body.sphere.albedo !== undefined || body.sphere.hole || !body.place?.star) return;
          const address = placeKey(body.place);
          const entry = body.sphere.life ? undefined : requestEntry(address, body.place, eye.time);
          const record = body.sphere.life ? recordOfLived(address, body.sphere.life) : entry?.answer?.ok ? entry.answer.value ?? undefined : undefined;
          yield { address, body, record };
        },
        size({ body, record }) {
          const arcM = record ? Math.max(body.sphere.radiusM, record.quarry.orbitAu * PHYSICS.astronomicalUnitM) : body.sphere.radiusM;
          return { distanceM: body.distanceM, radiusM: arcM, errorM: 0 };
        },
        children: () => [],
        flat({ address, body, record }, eye, out) {
          if (!record) return;
          const lineFilter = mode === 'petrova-line-only' ? { ...record.lineFilter, lineOnly: true } : record.lineFilter;
          const fullRecord = lineFilter === record.lineFilter ? record : { ...record, lineFilter };
          drawn.set(address, fullRecord);
          attachToSpace(out, body.system, {
            record: fullRecord,
            view: mode,
            starPositionM: [body.sphere.position[0], body.sphere.position[1], body.sphere.position[2]],
            moment: eye.time,
          });
        },
      };
      return { 'star-life': level };
    },
    drawView(out, view, request) {
      if (!lastAsk || (view !== 'petrova' && view !== 'petrova-line-only')) return;
      const mode: StarLifeViewMode = view === 'petrova-line-only' ? 'petrova-line-only' : 'petrova';
      const { bodies, systems } = lastAsk;
      for (const { scene } of systems?.values() ?? []) {
        attachScene(out, scene, mode, request.time, request.address);
      }
      if (bodies && !systems?.has(bodies.frame.id)) {
        attachScene(out, bodies, mode, request.time, request.address);
      }
    },
  };
}
