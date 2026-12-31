import type { Bands } from '../../../../core/physics/light/emission/bands';
import { each } from '../../../../core/math/geometry/components';
import { len, sub, type Vector3 } from '../../../../core/math/vec';
import { convert, PC_PER_KPC, universeFrame, type Frame } from '../../../../core/physics/frames/coordinates';
import { flatBox, groundColour } from '../../../../engine/render/debug-picture/cells';
import type { Cell, Eye, WorldLevel } from '../../../../engine/render/level/world';
import type { Clouds } from '../../../../engine/render/volume/clouds/gives';
import { broken, succeeded } from '../../../../core/result';
import type { bricksAhead } from './ahead';
import { fillVolume, type Fill } from './fill';
import type { CloudSlots, VolumeStore } from '../../../../engine/render/volume/clouds/store';
import type { CloudSpace } from '../../../../engine/render/volume/clouds/samples';
import type { VolumeSpace } from '../../../../engine/render/volume/march/layout';
import type { VtTree } from '../../../../engine/render/volume/tree';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import { VT_INTERIOR, VT_LEVEL_MAX, vtCellSize, vtRootLevel } from '../../../../universe/web/lattice';

export interface Atmosphere extends Cell {
  own: Frame;
  place: PlaceParts;
  galaxy?: string;
  radiusM: number;
  clouds: Clouds;
  giant?: boolean;
}
export interface Volume extends Atmosphere {
  store: VolumeStore;
  node: number;
  rootLevel: number;
  leastM: Vector3;
  mostM: Vector3;
  centreM: Vector3;
  edgeM: number;
  tree: VtTree;
}

export function cloudLevels(drawn: Map<string, object>, tell: (message: string) => void, slots: CloudSlots, outlines = false, ahead?: ReturnType<typeof bricksAhead>, bands?: Bands): WorldLevel<Volume, Atmosphere | Volume> {
  function drawnBox({ own, leastM, mostM, centreM, radiusM, giant, edgeM }: Volume, eye: Eye): Fill {
    const eyeM = convert(eye.at, own).offset, awayM = len(sub(centreM, eyeM)), widePx = Math.sqrt(3) * edgeM * eye.focalPx / Math.max(awayM, edgeM);
    // source: OURS, a box stays the same for an eye that moves less than an eighth of its way to it, and is made at a power of two of cells
    const stepM = Math.max(edgeM, awayM) / 8, snapped = each(i => centreM[i]! + Math.round((eyeM[i]! - centreM[i]!) / stepM) * stepM);
    return { leastM, mostM, centreM, radiusM, giant, edgeM, side: Math.min(VT_INTERIOR, 2 ** Math.ceil(Math.log2(Math.max(1, widePx)))), eyeM: snapped, bands };
  }
  const made = (item: Volume, eye: Eye, errorPx: number) => ahead!.need(item.address, placeKey(item.place), eye.time, drawnBox(item, eye), errorPx);
  // source: OURS, a box stands until all the finer ones in its place have come, so that nothing is ever missing between two levels
  function finerStand(item: Volume, eye: Eye): boolean {
    const { edgeM, clouds, centreM, own } = item;
    if (clouds.widestM !== undefined && edgeM > clouds.widestM) return true;
    const errorPx = edgeM / (2 * VT_INTERIOR) * eye.focalPx / Math.max(1, len(sub(centreM, convert(eye.at, own).offset)));
    if (!made(item, eye, errorPx)) return false;
    let all = true;
    for (const child of levels.here(item, eye)) if (!made(child, eye, errorPx)) all = false;
    return all;
  }
  const levels: WorldLevel<Volume, Atmosphere | Volume> = {
    *here(parent) {
      const { place, own, radiusM, clouds, giant, galaxy = place.galaxy } = parent;
      const store = 'node' in parent ? parent.store : slots.at(galaxy);
      if (!store) return tell('Shared volume tree not in yet for ' + galaxy);
      const { tree } = store;
      let first: number, count: number, rootLevel: number;
      if ('node' in parent) {
        first = tree.split(parent.node);
        if (!first) return tell('No volume slots left to divide ' + parent.address);
        count = 8;
        rootLevel = parent.rootLevel;
      } else {
        rootLevel = vtRootLevel(radiusM, radiusM);
        const outer = radiusM + vtCellSize(rootLevel);
        const added = tree.addSystem({ rotation: universeFrame().rotation, scale: 1, translation: [0, 0, 0],
          aabbLo: [-outer, -outer, -outer], aabbHi: [outer, outer, outer], rootLevel, maxLevel: VT_LEVEL_MAX,
          kpcPerUnit: own.unitPc / PC_PER_KPC, tableRow: 0, eyeRow: 0 });
        if (!added.ok) return tell(added.error.message);
        slots.hold(store, added.value, own);
        const roots = tree.roots[added.value]!;
        first = roots.first;
        count = roots.dims[0] * roots.dims[1] * roots.dims[2];
      }
      const ready: Volume[] = [];
      for (let node = first; node < first + count; node++) {
        const { lo: leastM, edge: edgeM } = tree.box(node);
        const mostM = each(i => leastM[i]! + edgeM);
        const centreM = each(i => leastM[i]! + edgeM / 2);
        if (clouds.holds && !clouds.holds(centreM, Math.sqrt(3) * edgeM / 2)) continue;
        if (giant && len(centreM) + Math.sqrt(3) * edgeM / 2 <= radiusM) continue;
        const address = placeKey({ ...place, thing: ['cloud', tree.level(node), ...tree.cell(node)].join(' ') });
        ready.push({ own, place, radiusM, clouds, giant, node, rootLevel, address, leastM, mostM, edgeM, centreM, tree, store });
      }
      yield* ready;
    },
    size({ own, centreM, edgeM }, eye) {
      const deltaM = sub(centreM, convert(eye.at, own).offset);
      const distanceM = len(each(i => Math.max(0, Math.abs(deltaM[i]!) - edgeM / 2)));
      // source: distance from the centre of a voxel to its face. The world tree projects this once.
      const errorM = edgeM / (2 * VT_INTERIOR);
      return { distanceM, radiusM: Math.sqrt(3) * edgeM / 2, errorM };
    },
    children(item, eye) {
      const { node, rootLevel, tree, edgeM, clouds } = item;
      if (clouds.finestM !== undefined && edgeM / VT_INTERIOR <= clouds.finestM) return [];
      // source: VtTree.cell holds signed 32-bit indices with two root cells on either side plus the outer shell.
      if (tree.level(node) >= Math.min(VT_LEVEL_MAX, rootLevel + 29)) return [];
      return outlines || !ahead || finerStand(item, eye) ? ['cloud-volumes/cells'] : [];
    },
    flat(item, eye, out, radiusPx, errorPx) {
      const { own, node, rootLevel, address, leastM, mostM, edgeM, clouds, tree, store, centreM, radiusM, giant } = item;
      const level = tree.level(node);
      const read = (side: number, eyeM?: Vector3) => {
        const box = { leastM, mostM, centreM, radiusM, giant, edgeM, side, eyeM, ...eyeM && { bands } };
        if (ahead) return ahead.need(address, placeKey(item.place), eye.time, outlines ? box : drawnBox(item, eye), errorPx);
        if (typeof document !== 'undefined') return broken('Supply the maker crew before drawing clouds on the page');
        return { result: fillVolume(clouds, box), fillMs: undefined };
      };
      if (outlines) {
        const made = read(1);
        if (!made) return;
        const { result, fillMs } = made;
        if (!result.ok) return tell(JSON.stringify(result.error));
        const filled = result.value;
        if (!filled || !('waterKgM3' in filled)) return broken('A cell outline needs mass and phase');
        const waterKgM3 = filled.waterKgM3[0]!, iceShare = filled.iceShare[0]!;
        if (!(waterKgM3 > 0 || filled.rainPerKm[0]! > 0)) return;
        flatBox(out, out.space(own), leastM, mostM, groundColour(level - rootLevel));
        drawn.set(address, { level, leastM, mostM, edgeM, waterKgM3, iceShare, fillMs });
        return;
      }
      let fillMs: number | undefined;
      const packed = slots.pack(store, node, slot => {
        const side = slot === undefined ? 1 : Math.max(1, Math.min(VT_INTERIOR, Math.ceil(2 * radiusPx)));
        const made = read(side, convert(eye.at, own).offset);
        if (!made) return succeeded(undefined);
        fillMs = made.fillMs;
        const { result } = made;
        if (!result.ok) return result;
        const filled = result.value;
        if (!filled) return succeeded(undefined);
        if ('density' in filled) return succeeded({ ...filled, slot });
        if (!('maxExtinctionPerM' in filled)) return broken('A lit cloud volume needs its extinction bound');
        const active = filled.maxExtinctionPerM > 0 || filled.maxEmissionPerM > 0;
        return succeeded({ ...filled, slot: active ? slot : undefined });
      });
      if (!packed.ok) return tell(JSON.stringify(packed.error));
      const volume = packed.value;
      if (!volume) return;
      if ('density' in volume) {
        const index = out.space(own);
        const space: Partial<CloudSpace> = out.spaces[index]!;
        if (space.cloudBricks) space.cloudBricks.push(volume);
        else Object.assign(space, { cloudBricks: [volume] });
        drawn.set(address, { level, leastM, mostM, edgeM, slot: volume.slot, samples: volume.samples, fillMs });
        return;
      }
      const { slot } = volume;
      const active = volume.maxExtinctionPerM > 0 || volume.maxEmissionPerM > 0;
      if (slot === undefined && active) tell('Cloud volume store full. Keeping coarse bounds until slots are free.');
      drawn.set(address, {
        level, leastM, mostM, edgeM, slot,
        lamps: volume.lamps.length,
        puffs: volume.extras?.[2] ? volume.extras[2].length / 8 : 0,
        fillMs,
      });
      if (!active) return;
      const index = out.space(own);
      const space: Partial<VolumeSpace> = out.spaces[index]!;
      if (space.volumes) space.volumes.push(volume);
      else {
        const first: VolumeSpace = { ...out.spaces[index]!, volumes: [volume] };
        out.spaces[index] = first;
      }
    },
  };
  return levels;
}
