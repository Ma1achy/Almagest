import { add, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { failed, succeeded } from '../../../core/result';
import type { UnitInterval } from '../../../core/units';
import type { Answer } from '../../../universe/address/faces';
import type { GalaxyColours, Observed } from '../volume/galaxies/part-colour';
import { GALAXY_HOOK } from '../volume/galaxies/part';
import { emptyPoint } from './row-edits';
import { NEBULA_POINT_FLOATS, type NebulaPoints } from '../volume/nebulae/points';
import { nebulaBlock } from '../volume/nebulae/rows';
import type { MadeMap, SeenNebula } from '../volume/nebulae/maps.gpu';
import type { FlatView } from '../debug-picture/view';
import type { GalaxyLight, LuminousSpace } from '../volume/scene/radiance';
import type { Channels } from './bands';
import type { LightScene, PackedFramePointBatch } from './contract';
import type { VolumeShelf } from './volume-shelf';
import type { VolumeBlock } from './volume-store';

export interface Inventory {
  watts: Vector3;
  diffuseW: Vector3;
  regionsW: Vector3;
  pointsW: Vector3;
}

export function packNebulaPoints({ count, rows: given, dark = [] }: NebulaPoints, channels: Channels, unitPc: number, galaxyFrameIndex: number): PackedFramePointBatch {
  // source: isotropic volume emissivity per steradian and Tolman surface brightness dimming.
  const perSr = 1 / (4 * Math.PI * (1 + channels.bands.z) ** 4), unitM = unitPc * parsecM;
  const data = new Float32Array(count * 12), words = new Uint32Array(data.buffer);
  for (let i = 0; i < count; i++) {
    const from = NEBULA_POINT_FLOATS * i, o = 12 * i;
    for (let c = 0; c < 3; c++) { data[o + c] = given[from + c]! / unitPc; data[o + 4 + c] = given[from + 4 + c]!; }
    data[o + 3] = given[from + 3]! * parsecM;
    data[o + 8] = unitM;
    words[o + 9] = galaxyFrameIndex & 0x3fffffff;
    words[o + 10] = 1 | 2;
    data[o + 11] = perSr;
  }
  for (const i of dark) emptyPoint(data, words, 12 * i);
  return { count, data, hasOpaque: false, generalCandidates: count };
}

const FALLBACK_RADIUS = 0.5;

export function seenNebulae(spaces: readonly LuminousSpace[], view: FlatView, focalPx: number): SeenNebula[] {
  return spaces.flatMap(({ light }) => {
    const part = light?.parts[0];
    if (!part || !light.nebulae) return [];
    const eye = view.eye(part.frame);
    return light.nebulae.list.map(nebula => ({ nebula, radiusPx: focalPx * nebula.radius / Math.max(len(sub(nebula.at, eye)), nebula.radius / 100) }));
  });
}

export interface MarchFrom {
  readonly observed: Observed;
  readonly colours: GalaxyColours;
  readonly shelf: VolumeShelf;
  readonly dark?: boolean;
  readonly pass?: number;
  sheet?(address: string): MadeMap | undefined;
  comes?(address: string): boolean;
  readonly room?: { left: number; nebulae: number };
  readonly pack?: (points: NebulaPoints, unitPc: number, frame: number) => PackedFramePointBatch | undefined;
}

const rowsOf = (blocks: readonly (VolumeBlock | undefined)[]) => blocks.reduce((sum, block) => sum + (block ? Math.ceil(Math.max(block.data.length / 4, block.room ?? 0)) : 0), 0);

// source: OURS, the maps of nebulae fill a share of their own first, then take the room that far galaxies would have; one that finds none stays an even light
function fits(block: VolumeBlock, room: MarchFrom['room']): boolean {
  if (!room) return true;
  const rows = rowsOf([block]), from = rows <= room.nebulae ? 'nebulae' : 'left';
  if (rows > room[from]) return false;
  room[from] -= rows;
  return true;
}

function roomFor({ parts }: GalaxyLight, { observed, colours, shelf }: MarchFrom): number {
  return parts.reduce((sum, part) => sum + rowsOf([shelf.get(part.matter), colours.of(part, observed), shelf.get(part.tree), part.near]), 0);
}

function giveMarch(scene: LightScene, field: GalaxyLight, resolvedW: Vector3, perSr: number, shown: UnitInterval, march: MarchFrom, side?: 'finer' | 'coarser'): number {
  // source: OURS, of two maps of one galaxy each ray takes the one or the other, by the share that has come, so that a change of maps costs no step more
  const weight = side ? 1 : shown, way = side === 'finer' ? -2 - shown : side === 'coarser' ? -4 - shown : shown - 1;
  const { observed, colours, shelf, dark, pass = 0, sheet = () => undefined, comes = () => false, room, pack } = march;
  const { address, parts, watts, nebulae } = field, whole = parts.reduce((sum, part) => sum + part.lum, 0);
  if (room) {
    const wanted = roomFor(field, march);
    if (wanted > room.left) return 0;
    room.left -= wanted;
  }
  let given = 0;
  for (const part of parts) {
    const { frame, unitPc, radius } = part, unitM = unitPc * parsecM, matter = shelf.get(part.matter), tree = shelf.get(part.tree);
    if (!matter || !tree) continue;
    const colour = colours.of(part, observed);
    const kept = given === 0 && nebulae && [nebulae.stir, ...nebulae.list.map(({ map, address: name }) => map ?? sheet(name)?.block)].flatMap(block => {
      const found = typeof block === 'string' ? shelf.get(block) : block;
      return found && fits(found, room) ? [found] : [];
    });
    given++;
    const own = whole > 0 ? part.lum / whole : 0, share = perSr * own * weight / unitM / unitM, knots = colours.knotsOf(part, observed, scale(watts, own * shown));
    if (knots) scene.addFramePointBatch(pack?.(knots, unitPc, frame) ?? packNebulaPoints(knots, scene.channels, unitPc, frame));
    scene.add({
      kind: 'custom-volume', address, emitterId: scene.emitterId(address), frame, unitM, hookId: GALAXY_HOOK,
      least: [-radius, -radius, -radius], edge: 2 * radius,
      params: [...scale(watts, share), dark ? 1 : way], more: [...scale(resolvedW, share), 0], beside: part.near,
      blocks: [matter, colour, tree],
      ...kept && { inside: nebulae.list.map(({ address: name, map, at, radius: wide }) => ({ key: name + (map ? '+' : sheet(name)?.block.key ?? ''), at, radius: wide })) },
      ...kept && { kept, rows: first => nebulaBlock(part.matter, pass, nebulae!, colour, perSr * weight / unitM / unitM, { first, sheet, comes }) },
    });
  }
  return given;
}

export function galaxyScene(
  scene: LightScene,
  field: GalaxyLight,
  unitPc: number,
  galaxyFrameIndex: number,
  pointsW: Vector3,
  march: MarchFrom,
  points = packNebulaPoints(field.regions, scene.channels, unitPc, galaxyFrameIndex),
): Answer<Inventory> {
  const { channels } = scene, { address, watts, regions, older } = field, resolvedW = add(pointsW, field.regions.takenW), regionsW = regions.takenW;
  const diffuseW = sub(sub(watts, pointsW), regionsW);
  if (diffuseW.some(w => w < 0)) return failed({ kind: 'outside-law', law: 'light',
    says: 'Reconcile the point and line power with the parent spectrum at ' + address });
  // source: isotropic volume emissivity per steradian and Tolman surface brightness dimming.
  const perSr = 1 / (4 * Math.PI * (1 + channels.bands.z) ** 4);
  const stood = older?.length ? { ...field, parts: older } : undefined, { room } = march;
  const shown = stood && room && roomFor(field, march) + roomFor(stood, march) > room.left ? 1 : field.shown ?? 1;
  const isTwo = !!stood && shown < 1, isMarched = giveMarch(scene, field, resolvedW, perSr, shown, march, isTwo ? 'finer' : undefined) > 0, left = isMarched ? 1 - shown : 1;
  if (isMarched && stood && left > 0) giveMarch(scene, stood, resolvedW, perSr, left, march, 'coarser');
  else if (left > 0 && diffuseW.some(w => w > 0)) {
    const unitM = unitPc * parsecM;
    scene.add({
      kind: 'frame-point', address, emitterId: scene.emitterId(address), frame: galaxyFrameIndex, position: [0, 0, 0],
      unitM, radiusM: FALLBACK_RADIUS * unitM, powerW: scale(diffuseW, left), perSr, transparent: true, volumeWhenResolved: true,
    });
  }
  scene.addFramePointBatch(points);
  return succeeded({ watts, diffuseW, regionsW, pointsW });
}
