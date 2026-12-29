import { PC_PER_KM, convert, type Frame, type Vec3 } from '../../core/physics/frames/coordinates';
import { add, len, scale, sub } from '../../core/math/vec';
import { attemptAsync, failed, succeeded } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { Answer, AnswerFault, Faces, PlaceAsked } from '../../universe/address/faces';
import { placeKey, placeParts, touches, type TileAt } from '../../universe/address/place-key';
import { cellMiddle } from '../../engine/run/things/place';
import { Shape } from '../../engine/render/debug-picture/scene';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import type { Cell, WorldLevel } from '../../engine/render/level/world';
import { censusLevel } from '../../engine/simulate/minds/inventory';
import { censusMark, censusMarkFacts, type CensusMark } from '../../engine/simulate/minds/census-mark';
import { sayFault } from '../plug/register';

export const CENSUS_VIEW = 'things/census';
const MARK_COLOUR = 0xffd2eeee;
const MARK_PX = 5;

interface CensusCell extends Cell {
  readonly frame: Frame;
  readonly position: Vec3;
  readonly direction: Vec3;
  readonly tile: TileAt;
  readonly bodyAddress: string;
  readonly metresPerUnit: number;
  readonly radiusM: number;
}

function registerTile(tile: TileAt, radiusM: number): TileAt | undefined {
  const level = censusLevel(radiusM);
  if (tile.level < level) return;
  const across = 2 ** (tile.level - level);
  return { face: tile.face, level, i: Math.floor(tile.i / across), j: Math.floor(tile.j / across) };
}

function onGround(cell: Cell): cell is Cell & { readonly frame: Frame; readonly ground: { readonly radiusM: number } } {
  return 'frame' in cell && typeof cell.frame === 'object' && cell.frame !== null && 'unitPc' in cell.frame &&
    'ground' in cell && typeof cell.ground === 'object' && cell.ground !== null && 'radiusM' in cell.ground &&
    typeof cell.ground.radiusM === 'number';
}

interface Reading {
  used: boolean;
  reading?: Answer<CensusMark>;
  stop?: () => void;
}

export function censusWorld({ take, wake }: Pick<WorldHost, 'take' | 'wake'>): OpenWorld {
  const faults = new Set<string>();
  const seen = new Set<string>();
  const drawn = new Map<string, CensusMark>();
  const readings = new Map<string, Reading>();
  const ask = async (entry: Reading, place: PlaceAsked, bodyAddress: string, tile: TileAt): Promise<Answer<CensusMark>> => {
    const [minds, ground] = await Promise.all([take('minds'), take('ground')]);
    if (!minds.ok) return minds;
    if (!ground.ok) return ground;
    const moved = (places: readonly string[]) => {
      if (readings.get(place.address) !== entry || !touches(places, bodyAddress)) return;
      readings.delete(place.address);
      entry.stop?.();
      wake();
    };
    if (readings.get(place.address) === entry) {
      const stop = minds.value.moved?.(moved);
      entry.stop = () => stop?.();
    }
    return readCensus(place, bodyAddress, tile, minds.value, ground.value);
  };

  function open(place: PlaceAsked, bodyAddress: string, tile: TileAt) {
    const entry: Reading = { used: true };
    heard(attemptAsync(() => ask(entry, place, bodyAddress, tile), (thrown): AnswerFault => ({
      kind: 'not-loaded', face: 'minds', why: String(thrown),
    })).then(answer => {
      entry.reading = answer.ok ? answer.value : answer;
      if (readings.get(place.address) === entry) wake();
    }), 'Animal census at ' + place.address);
    readings.set(place.address, entry);
    return entry;
  }

  let moment: PlaceAsked['moment'] | undefined;
  const level: WorldLevel<CensusCell> = {
    *here(parent) {
      if (!parent.pictureKey || !onGround(parent)) return;
      const parts = placeParts(parent.pictureKey);
      if (!parts.ok || !parts.value.ground) return;
      const { radiusM } = parent.ground;
      const tile = registerTile(parts.value.ground, radiusM);
      if (!tile) return;
      const { galaxy, star, body } = parts.value;
      const bodyAddress = placeKey({ galaxy, star, body });
      const address = placeKey({ galaxy, star, body, ground: tile });
      if (seen.has(address)) return;
      seen.add(address);
      const { dir, reachM } = cellMiddle({ frame: parent.frame.id, at: [tile.face, tile.i, tile.j], level: tile.level }, radiusM);
      const metresPerUnit = parent.frame.unitPc * 1000 / PC_PER_KM;
      yield { address, pictureKey: address, bodyAddress, tile, frame: parent.frame, position: scale(dir, radiusM / metresPerUnit),
        direction: [...dir], metresPerUnit, radiusM: reachM };
    },
    size({ position, frame, metresPerUnit, radiusM }, eye) {
      const distanceM = len(sub(convert(eye.at, frame).offset, position)) * metresPerUnit;
      return { distanceM, radiusM, errorM: 0 };
    },
    children: () => [],
    flat({ address, bodyAddress, tile, frame, position, direction, metresPerUnit }, eye, out) {
      const entry = readings.get(address) ?? open({ address, moment: eye.time }, bodyAddress, tile);
      entry.used = true;
      if (!entry.reading) return [address];
      if (!entry.reading.ok) {
        faults.add(`${address} — ${sayFault(entry.reading.error)}`);
        return;
      }
      const { represented, heightM } = entry.reading.value;
      drawn.set(address, entry.reading.value);
      if (!represented) return;
      const space = out.space(frame);
      const surface = add(position, direction, heightM / metresPerUnit);
      const owner = out.by;
      out.by = address;
      out.mark(space, ...surface, MARK_COLOUR, MARK_PX, 2, Shape.pin);
      out.text(space, surface, String(represented), MARK_COLOUR, MARK_PX);
      out.by = owner;
    },
  };

  return {
    roots: [CENSUS_VIEW],
    begin(request) {
      seen.clear();
      drawn.clear();
      faults.clear();
      for (const [address, entry] of readings) {
        if (!entry.used || moment !== request.time || request.debug.system !== CENSUS_VIEW) {
          entry.stop?.();
          readings.delete(address);
        } else entry.used = false;
      }
      moment = request.time;
    },
    levels({ request }): Readonly<Record<string, WorldLevel<Cell>>> {
      return request.debug.system === CENSUS_VIEW ? { [CENSUS_VIEW]: level } : {};
    },
    about(address) {
      const mark = drawn.get(address);
      return mark && censusMarkFacts(mark);
    },
    get faults() { return [...faults]; },
  };
}

async function readCensus(
  place: PlaceAsked, bodyAddress: string, tile: TileAt, minds: Faces['minds'], ground: Faces['ground'],
): Promise<Answer<CensusMark>> {
  const mind = await minds.of(place);
  if (!mind.ok) return mind;
  if (!mind.value.inventory) return failed({ kind: 'part-not-in-yet', what: 'addressed animal census' });
  const inventory = await mind.value.inventory(tile);
  if (!inventory.ok) return inventory;
  const land = await ground.of({ ...place, address: bodyAddress });
  if (!land.ok) return land;
  const surface = land.value.at(inventory.value.spot);
  if (!surface.ok) return surface;
  const mark = censusMark(inventory.value);
  return mark.ok ? succeeded({ ...mark.value, heightM: surface.value.heightM }) : mark;
}
