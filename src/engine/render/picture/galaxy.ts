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

export function packNebulaPoints({ count, rows: given, dark = [], left }: NebulaPoints, channels: Channels, unitPc: number, galaxyFrameIndex: number): PackedFramePointBatch {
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
  dark.forEach((i, k) => { const share = left?.[k] ?? 0; if (share > 0) data[12 * i + 11] = share * perSr; else emptyPoint(data, words, 12 * i); });
  return { count, data, hasOpaque: false, generalCandidates: count };
}

const FALLBACK_RADIUS = 0.5;
// source: OURS, a place whose light passes from one look to the next is looked at anew so many times on the way
const SHARE_STEPS = 8;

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

// source: OURS, a nebula whose map finds no room among the volumes is its dot again, for its light must not be lost
function giveBack(scene: LightScene, { regions, nebulae }: GalaxyLight, held: ReadonlySet<string> | undefined, shown: number, unitPc: number, frame: number): void {
  const lost = nebulae?.list.filter(({ dot, map }) => dot !== undefined && (!held || map && !held.has(map)));
  if (!lost?.length) return;
  const rows = new Float32Array(NEBULA_POINT_FLOATS * lost.length);
  lost.forEach(({ dot, share = 1 }, i) => {
    rows.set(regions.rows.subarray(NEBULA_POINT_FLOATS * dot!, NEBULA_POINT_FLOATS * (dot! + 1)), NEBULA_POINT_FLOATS * i);
    for (let c = 4; c < NEBULA_POINT_FLOATS; c++) rows[NEBULA_POINT_FLOATS * i + c]! *= share * shown;
  });
  scene.addFramePointBatch(packNebulaPoints({ key: '', count: lost.length, rows, takenW: [0, 0, 0] }, scene.channels, unitPc, frame));
}

function roomFor({ parts }: GalaxyLight, { observed, colours, shelf }: MarchFrom): number {
  return parts.reduce((sum, part) => sum + rowsOf([shelf.get(part.matter), colours.of(part, observed), shelf.get(part.tree), part.near]), 0);
}

// source: OURS, of two maps of one galaxy each ray takes the one or the other, by the share that has come, so that a change of maps costs no step more
interface Side { readonly is: 'finer' | 'coarser'; readonly share: UnitInterval }

function giveMarch(scene: LightScene, field: GalaxyLight, resolvedW: Vector3, perSr: number, held: Set<string>, march: MarchFrom, side?: Side): number {
  const { observed, colours, shelf, dark, pass = 0, sheet = () => undefined, comes = () => false, room, pack } = march;
  const { address, parts, nebulae, own: shown = 1 } = field, watts = scale(field.watts, shown), whole = parts.reduce((sum, part) => sum + part.lum, 0);
  const way = !side ? shown - 1 : (side.is === 'finer' ? -2 : -4) - side.share;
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
    if (kept) for (const { key } of kept) held.add(key);
    const own = whole > 0 ? part.lum / whole : 0, share = perSr * own / unitM / unitM, knots = colours.knotsOf(part, observed, scale(watts, own * (side?.share ?? 1)));
    if (knots) scene.addFramePointBatch(pack?.(knots, unitPc, frame) ?? packNebulaPoints(knots, scene.channels, unitPc, frame));
    scene.add({
      kind: 'custom-volume', address, emitterId: scene.emitterId(address), frame, unitM, hookId: GALAXY_HOOK,
      least: [-radius, -radius, -radius], edge: 2 * radius,
      params: [...scale(watts, share), dark ? 1 : way], more: [...scale(resolvedW, share), 0], beside: part.near,
      blocks: [matter, colour, tree],
      ...kept && { inside: nebulae.list.map(({ address: name, map, at, radius: wide, share = 1 }) => ({ key: [name, map ?? sheet(name)?.block.key ?? '', Math.round(SHARE_STEPS * share)].join('+'), at, radius: wide })) },
      ...kept && { kept, rows: first => nebulaBlock(part.matter, pass, nebulae!, colour, shown * perSr / unitM / unitM, { first, sheet, comes }) },
    });
  }
  return given;
}

const atLeastNone = (watts: Vector3) => watts.map(w => Math.max(0, w)) as Vector3;
function dimmed({ count, data: given, hasOpaque, generalCandidates }: PackedFramePointBatch, share: number): PackedFramePointBatch {
  const data = given.slice();
  for (let at = 11; at < data.length; at += 12) data[at]! *= share;
  return { count, data, hasOpaque, generalCandidates };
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
  const { channels } = scene, { address, watts, regions, own: shown = 1, dotW = watts, older } = field, regionsW = scale(regions.takenW, shown);
  const whole = scale(watts, shown), left = sub(sub(whole, pointsW), regionsW), diffuseW = shown < 1 ? atLeastNone(left) : left;
  // source: OURS, stars that are drawn one by one before the map has come take their light from the dot too
  const stillW = atLeastNone(sub(scale(dotW, 1 - shown), sub(diffuseW, left)));
  if (diffuseW.some(w => w < 0)) return failed({ kind: 'outside-law', law: 'light',
    says: 'Reconcile the point and line power with the parent spectrum at ' + address });
  // source: isotropic volume emissivity per steradian and Tolman surface brightness dimming.
  const perSr = 1 / (4 * Math.PI * (1 + channels.bands.z) ** 4);
  const stood = older?.length ? { ...field, parts: older } : undefined, { room } = march, resolvedW = add(pointsW, regionsW), held = new Set<string>();
  const come = stood && !(room && roomFor(field, march) + roomFor(stood, march) > room.left) ? field.shown ?? 1 : 1;
  const given = giveMarch(scene, field, resolvedW, perSr, held, march, come < 1 ? { is: 'finer', share: come } : undefined), powerW = given ? stillW : add(stillW, diffuseW);
  if (given && stood && come < 1) giveMarch(scene, stood, resolvedW, perSr, held, march, { is: 'coarser', share: 1 - come });
  giveBack(scene, field, given ? held : undefined, shown, unitPc, galaxyFrameIndex);
  if (powerW.some(w => w > 0)) {
    const unitM = unitPc * parsecM;
    scene.add({
      kind: 'frame-point', address, emitterId: scene.emitterId(address), frame: galaxyFrameIndex, position: [0, 0, 0],
      unitM, radiusM: FALLBACK_RADIUS * unitM, powerW, perSr, transparent: true, volumeWhenResolved: true,
    });
  }
  scene.addFramePointBatch(shown < 1 ? dimmed(points, shown) : points);
  return succeeded({ watts, diffuseW, regionsW, pointsW });
}
