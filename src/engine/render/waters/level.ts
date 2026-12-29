import type { CameraState } from '../camera/flight/state';
import { UNIVERSE_CELL_PC } from '../../../core/physics/frames/coordinates';
import type { FlatSpace } from '../debug-picture/scene';
import { classifyFrustum, webFrustum, type Frustum, type WebSelection } from '../level/web';
import type { SeaTile, WebSea } from '../web/sea';
import { mpcToMetres } from '../../simulate/web/entries';
import type { Cell, WorldLevel } from '../level/world';

interface SeaCell extends Cell { tile: SeaTile; octants: number[] }

const WHOLE = 255;

export function seaLevel(sea: WebSea, space: FlatSpace, camera: CameraState, selection: WebSelection): WorldLevel<SeaCell> {
  let frustum: Frustum | undefined;
  return {
    steady: true,
    *here(_, eye) {
      frustum = webFrustum(camera, eye.frames, space, sea.originCell);
      for (const tile of sea.shown) {
        if (tile.covered === WHOLE || !sea.density(tile.level)) continue;
        const octants: number[] = [];
        for (let octant = 0; octant < 8; octant++)
          if (!(tile.covered >> octant & 1) && classifyFrustum(sea.box(tile, octant), frustum) > 0) octants.push(octant);
        if (octants.length) yield { address: `sea/${tile.name}`, tile, octants };
      }
    },
    size({ tile }) {
      const away = Math.hypot(...tile.corner.map((x, a) => x + tile.wide / 2 - sea.originCell[a]! - frustum!.eyeMpc[a]!));
      return { distanceM: mpcToMetres(Math.max(away, 1 / UNIVERSE_CELL_PC)), radiusM: mpcToMetres(tile.wide * Math.sqrt(3) / 2), errorM: 0 };
    },
    children: () => [],
    flat({ tile, octants }, _, out) {
      const at = out.space(space.frame, space.cell), stands = selection.stands ??= [];
      for (const octant of octants) {
        const block = sea.block(tile, octant, at);
        stands.push(block);
        out.beside?.push({ slot: block.slot, level: 'sea', address: `sea/${tile.name}/${octant}`, words: block.words });
        selection.drawnMarks += block.count;
        selection.standsFor += Math.round(block.number);
      }
    },
  };
}
