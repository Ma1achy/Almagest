import { figureRiseM, placedOver } from '../../makers/land/planet-sites/land/ground/datum-radius';
import { BoundedMap } from '../../core/memory/cache';
import { len, scale, sub, unit, type Vector3 } from '../../core/math/vec';
import { failed, succeeded, type Result } from '../../core/result';
import { wanted, LIGHT_ERROR } from '../../engine/run/level/choose';
import { Things as ChosenThings } from '../../engine/run/things';
import type { ThingGround, ThingHere, Things } from '../../engine/run/things/gives';
import { poseOf } from '../../engine/run/things/items';
import { cellKey, type AnyKind, type Cell } from '../../engine/run/things/kind';
import { cellsRound, fieldSources, MOST_CELLS, placing, settingsOf, type Placed } from '../../engine/run/things/place';
import type { Faces, SolidItemAt } from '../../engine/run/things/solid';
import type { Item } from '../../makers/shared/records/things';
import type { AnswerFault, Spot } from '../../universe/address/faces';
import { holds, placeKey, type PlaceParts } from '../../universe/address/place-key';
import type { Moment } from '../../universe/time/clock';

interface LocalItem {
  readonly address: string;
  readonly kind: AnyKind;
  readonly item: Item<object, object>;
  readonly distanceM: number;
  readonly reachM: number;
  readonly centreM: Vector3;
}

const tooWide = (): Result<never, AnswerFault> => failed({ kind: 'outside-law', law: 'placed cells', says: 'Ask for a smaller area of the ground.' });

export function placedThings({ scene, ground, metresPerUnit }: ThingGround['thingGround'], kinds: readonly AnyKind[],
  place: PlaceParts, when: Moment, removed: ReadonlySet<string>, reliefAt: (spot: Spot) => Result<number, AnswerFault>): Omit<Things, 'ground'> {
  const chosen = new ChosenThings();
  chosen.follow(kinds, scene);
  const present = kinds.filter(kind => kind.place && chosen.chosen[kind.with ?? kind.id]);
  const work = placing(kinds).jobs!.cell!;
  const cache = new BoundedMap<string, readonly Item<object, object>[]>(MOST_CELLS);
  const faces = new WeakMap<AnyKind, WeakMap<object, Faces>>();
  const scope = placeKey(place);
  const body = { galaxy: place.galaxy, star: place.star, body: place.body };

  const overBall = (direction: Vector3, heightM: number) => heightM + figureRiseM(ground.land?.datum, ground.radiusM, direction);
  const select = (eyeM: Vector3, highM: number, radiusM: number, solids: boolean, moment: Moment): Result<readonly LocalItem[], AnswerFault> => {
    const layers: { kind: AnyKind; cell: Cell }[] = [];
    for (const kind of present) {
      if (solids && !kind.solid) continue;
      const chosen = settingsOf(kind, presentSettings(kind));
      if (chosen.amount === 0) continue;
      for (const [layer, level] of kind.place!.layers.entries()) {
        if (level.applies && !level.applies(ground.land)) continue;
        if (radiusM > level.cellM * Math.sqrt(MOST_CELLS)) return tooWide();
        for (const cell of cellsRound({ ...ground, eyeM, highM }, level.cellM, radiusM + level.cellM)) {
          layers.push({ kind, cell: { ...cell, layer } });
          if (layers.length > MOST_CELLS) return tooWide();
        }
      }
    }

    const near: LocalItem[] = [];
    for (const { kind, cell } of layers) {
      const [face, i, j] = cell.at;
      const tile = { face, level: cell.level, i, j };
      if (place.ground && !holds(placeKey({ ...body, ground: place.ground }), placeKey({ ...body, ground: tile }))) continue;
      const key = `${kind.id}|${cellKey(cell)}`, full = solids ? cache.get(key) : undefined;
      const items = full ?? cache.getOrMake(solids ? `${key}|contact` : key, () => {
        const made = work.run({ kind: kind.id, cell, ground: { ...ground, eyeM: [0, 0, 0] },
          whole: true, ...solids && { forContact: true }, settings: settingsOf(kind, presentSettings(kind)), on: fieldSources(kind, present) }) as Placed;
        return made.items;
      });
      for (const item of items) {
        if (item.place.frame !== ground.frame) continue;
        const address = placeKey({ ...body, ground: tile, thing: `${kind.id}:${cell.layer}:${item.n}` });
        if (!holds(scope, address) || removed.has(address)) continue;
        const reachM = kind.reachM(item), centreM = scale(poseOf(item.place, moment, metresPerUnit).offset, metresPerUnit);
        const distanceM = Math.max(0, len(sub(centreM, eyeM)) - reachM);
        if (distanceM <= radiusM) near.push({ address, kind, item, distanceM, reachM, centreM });
      }
    }
    return succeeded(near.sort((a, b) => a.distanceM - b.distanceM || (a.address < b.address ? -1 : 1)));
  };

  const presentSettings = (kind: AnyKind) => chosen.chosen[kind.with ?? kind.id];
  return {
    near(spot, radiusM, most): Result<readonly ThingHere[], AnswerFault> {
      if (!spot.direction.every(Number.isFinite) || !(len(spot.direction) > 0) || !Number.isFinite(spot.cellM) || spot.cellM <= 0 ||
          !Number.isFinite(radiusM) || radiusM < 0 || !Number.isSafeInteger(most) || most < 0 ||
          spot.heightM !== undefined && !Number.isFinite(spot.heightM))
        return failed({ kind: 'outside-law', law: 'placed things', says: 'Supply a direction, a positive cell size, a radius, and a count.' });
      const direction = unit(spot.direction), height = reliefAt({ ...spot, direction });
      if (!height.ok) return height;
      const seen = select(placedOver(ground, direction, spot.heightM ?? height.value), overBall(direction, height.value), radiusM, false, when);
      if (!seen.ok) return seen;
      return succeeded(seen.value.slice(0, most).map(({ address, kind, item, reachM, centreM }) => {
        const height = kind.heightM?.(item.data);
        return { address, kind: kind.id, item, atM: centreM, heightM: height ?? 2 * reachM, ...height === undefined && { heightBound: true as const },
          level: wanted(kind.levels, item.data, { lengthM: spot.cellM, light: LIGHT_ERROR }) };
      }));
    },
    solids(atM, radiusM, moment = when): Result<readonly SolidItemAt[], AnswerFault> {
      if (!atM.every(Number.isFinite) || !(len(atM) > 0) || !Number.isFinite(radiusM) || radiusM < 0)
        return failed({ kind: 'outside-law', law: 'placed solids', says: 'Supply a position away from the centre and a nonnegative radius.' });
      const direction = unit(atM), height = reliefAt({ direction, cellM: Math.max(radiusM, Number.EPSILON) });
      if (!height.ok) return height;
      const near = select(atM, overBall(direction, height.value), radiusM, true, moment);
      if (!near.ok) return near;
      const parts: SolidItemAt[] = [];
      for (const { kind, address, item } of near.value) {
        const solid = kind.solid!, record = solid.of ? solid.of(item.data) : item.data;
        if (!record) continue;
        let known = faces.get(kind);
        if (!known) faces.set(kind, known = new WeakMap());
        let mesh = known.get(record);
        if (!mesh) known.set(record, mesh = solid.faces(record));
        const poseAt = (at: Moment) => {
          const { own, offset } = poseOf(item.place, at, metresPerUnit);
          return { atM: scale(offset, metresPerUnit), basis: [[...own[0]], [...own[1]], [...own[2]]] as [Vector3, Vector3, Vector3] };
        };
        const pieces = solid.at ? (item.pieces ?? []).flatMap((piece, n) => {
          const part = solid.at!(piece, item.data);
          return part ? [{ name: `${address}:${n}`, rows: part.rows, part: part.part ?? 0 }] : [];
        }) : [{ name: address, part: 0 }];
        if (pieces.length) parts.push({ name: address, what: kind.id, stuff: solid.stuff?.(item.data), ...poseAt(moment),
          ...item.place.way && { poseAt }, size: item.size ?? 1, pieces, mesh });
      }
      return succeeded(parts);
    },
  };
}
