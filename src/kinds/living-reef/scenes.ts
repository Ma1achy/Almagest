import { onSite, type KindScene } from '../../engine/scene';
import type { Copy, Thing } from '../../craft/laid/kind';
import { REEF_VIEWS, reefSeen } from '../../reef/places';
import '../../reef/code';
import { reefLaid, reefLamps, reefMists } from '../../reef/reef';
import { reefItem } from './index';

/** Without their sea, which a scene of a kind has not. */
export const scenes: readonly KindScene<Thing, Copy>[] = REEF_VIEWS.map(v => ({
  name: v, heavy: true, like: [`reef-life-images/${v}`], get sun() { const [az, el] = reefSeen(v).sun; return { heightDeg: el, azimuthDeg: ((90 - az) % 360 + 360) % 360 }; },
  get items() { return reefLaid(v).map((q, n) => reefItem(n, onSite(n, [0, 0, 0], 0).place as never, q, undefined, n ? [] : reefLamps(v), n ? [] : reefMists(v))); },
  get eye() { return reefSeen(v).eye; }, get to() { return reefSeen(v).look; }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(reefSeen(v).fov * Math.PI / 360) * 10 / 16); },
}));
