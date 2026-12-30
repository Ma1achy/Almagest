import { succeeded } from '../../core/result';
import { onto, panned, turned, zoomed, type MapCamera, type Stand } from '../../session/map/camera';
import type { MapMark, MapOf, MapPicture, MapViewport } from '../../session/map/gives';
import type { Answer } from '../../universe/address/faces';

export type MapMove =
  | { readonly kind: 'zoom'; readonly factor: number }
  | { readonly kind: 'pan'; readonly dxPx: number; readonly dyPx: number }
  | { readonly kind: 'turn'; readonly turnRad: number; readonly tiltRad: number }
  | { readonly kind: 'choose'; readonly xPx: number; readonly yPx: number }
  | { readonly kind: 'centre' }
  | { readonly kind: 'home' };

// source: a choice of presentation, seconds to glide onto the marked thing and the widths of it then shown
const GLIDE_S = .6, WIDTHS = 8;
const OVERHEAD: Stand = [[1, 0, 0], [0, -1, 0], [0, 0, 1]];

export function mapDesk(map: MapOf, axes: Stand = OVERHEAD) {
  let camera: MapCamera | undefined, marked: MapMark | null = null;
  let glide: { readonly from: MapCamera; readonly toM: MapMark['positionM']; readonly spanM: number; atS: number } | undefined;
  const look = (viewport: MapViewport): Answer<MapPicture> => {
    const picture = map.view(viewport, camera);
    if (picture.ok && !camera && !picture.value.coming.length) camera = picture.value.camera;
    return picture;
  };
  return {
    look,
    get marked() { return marked; },
    move(viewport: MapViewport, move: MapMove): Answer<MapPicture> {
      const now = look(viewport);
      if (!now.ok) return now;
      const at = camera ?? now.value.camera;
      glide = move.kind === 'centre' ? glide : undefined;
      switch (move.kind) {
        case 'zoom': camera = zoomed(at, move.factor); break;
        case 'pan': camera = panned(at, axes, viewport, move.dxPx, move.dyPx); break;
        case 'turn': camera = turned(at, move.turnRad, move.tiltRad); break;
        case 'home': camera = undefined; break;
        case 'choose': {
          const found = map.pick(viewport, move.xPx, move.yPx, at);
          if (!found.ok) return found;
          marked = found.value;
          break;
        }
        case 'centre': {
          if (marked) glide = { from: at, toM: marked.positionM, spanM: marked.radiusPx > 0 ? at.spanM * marked.radiusPx * WIDTHS / Math.min(viewport.widthPx, viewport.heightPx) : at.spanM, atS: 0 };
          break;
        }
      }
      return look(viewport);
    },
    tick(viewport: MapViewport, stepS: number): Answer<MapPicture | null> {
      if (!glide) return succeeded(null);
      glide.atS += stepS;
      camera = onto(glide.from, glide.toM, glide.spanM, glide.atS / GLIDE_S);
      if (glide.atS >= GLIDE_S) glide = undefined;
      return look(viewport);
    },
  };
}
