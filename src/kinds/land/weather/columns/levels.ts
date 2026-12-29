import { each } from '../../../../core/math/geometry/components';
import { len, sub, type Vector3 } from '../../../../core/math/vec';
import { convert, PC_PER_KPC, universeFrame, type Frame } from '../../../../core/physics/frames/coordinates';
import { flatBox, groundColour } from '../../../../engine/render/debug-picture/cells';
import type { Cell, WorldLevel } from '../../../../engine/render/level/world';
import type { Clouds } from '../../../../engine/render/volume/clouds/gives';
import { visibleBands } from '../../../../engine/render/matter/surface/answers';
import type { CloudSlots, VolumeStore } from '../../../../engine/render/volume/clouds/store';
import { litBrick, type CloudSpace } from '../../../../engine/render/volume/clouds/samples';
import type { VtTree } from '../../../../engine/render/volume/tree';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import { VT_INTERIOR, VT_LEVEL_MAX, vtCellSize, vtRootLevel } from '../../../../universe/web/lattice';

export interface Atmosphere extends Cell {
  own: Frame;
  place: PlaceParts;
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

export function cloudLevels(drawn: Map<string, object>, tell: (message: string) => void, slots: CloudSlots, outlines = false): WorldLevel<Volume, Atmosphere | Volume> {
  return {
    *here(parent) {
      const { place, own, radiusM, clouds, giant } = parent;
      const store = 'node' in parent ? parent.store : slots.at(place.galaxy);
      if (!store) return tell('Shared volume tree not in yet for ' + place.galaxy);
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
    children({ node, rootLevel, tree }) {
      // source: VtTree.cell holds signed 32-bit indices with two root cells on either side plus the outer shell.
      return tree.level(node) < Math.min(VT_LEVEL_MAX, rootLevel + 29) ? ['cloud-volumes/cells'] : [];
    },
    flat(item, eye, out, radiusPx) {
      const { own, node, rootLevel, address, leastM, mostM, edgeM, clouds, tree, store, centreM, radiusM, giant } = item;
      const level = tree.level(node);
      if (outlines) {
        const brick = clouds.brick({ leastM, mostM, radiusM, giant }, edgeM);
        if (!brick.ok) return tell(JSON.stringify(brick.error));
        const waterKgM3 = brick.value.waterKgM3[0]!, iceShare = brick.value.iceShare[0]!;
        if (!(waterKgM3 > 0 || brick.value.rainPerKm[0]! > 0)) return;
        flatBox(out, out.space(own), leastM, mostM, groundColour(level - rootLevel));
        drawn.set(address, { level, leastM, mostM, edgeM, waterKgM3, iceShare });
        return;
      }
      const cellM = edgeM / Math.max(1, Math.min(VT_INTERIOR, 2 * radiusPx));
      const opened = clouds.column({ direction: centreM, cellM });
      if (!opened.ok) return tell(JSON.stringify(opened.error));
      const sky = opened.value;
      const heightM = len(centreM) - sky.surfaceM, reachM = Math.sqrt(3) * edgeM / 2;
      if (heightM + reachM < 0 || heightM - reachM > sky.topM || !sky.topM) return;
      const result = slots.pack(store, node, slot => litBrick(sky, leastM, edgeM, convert(eye.at, own).offset, visibleBands, slot));
      if (!result.ok) return tell(JSON.stringify(result.error));
      const brick = result.value;
      const { slot } = brick;
      if (slot === undefined && brick.layers.length) tell('Cloud brick store full. Keeping mean columns until slots are free.');
      drawn.set(address, { level, leastM, mostM, edgeM, slot, samples: brick.samples, layers: brick.layers.length / 8 });
      if (!brick.layers.length && brick.groundPass === 1) return;
      const index = out.space(own);
      const space: Partial<CloudSpace> = out.spaces[index]!;
      if (space.cloudBricks) space.cloudBricks.push(brick);
      else {
        const first: CloudSpace = { ...out.spaces[index]!, cloudBricks: [brick] };
        out.spaces[index] = first;
      }
    },
  };
}
