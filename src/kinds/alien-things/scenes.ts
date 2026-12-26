import type { KindScene } from '../../engine/scene';
import { onSite } from '../../engine/scene';
import type { AlienId } from '../../makers/alien/places';
import { alienScene } from '../../makers/alien/places';
import { type Copy, type Thing, item } from '../../makers/craft/laid/kind';
import { alienLaid } from '../../makers/alien/maker';

/** The things of an old picture on a level site; the whole place, with its ground, water, rock and sky, is a scene of src/makers/alien. */
function of(id: AlienId, cam: string | undefined, name: string, sun: KindScene['sun'], like: string): KindScene<Thing, Copy> {
  let made: ReturnType<typeof item>[] | undefined; const view = { id, ...cam && { cam } };
  return { name, get items() { return made ??= alienLaid(view).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l)); }, get eye() { return alienScene(view).view.eye; }, get to() { return alienScene(view).view.look; }, get fovDeg() { const { fov, size } = alienScene(view).view; return 360 / Math.PI * Math.atan(Math.tan(fov * Math.PI / 360) * size[1] / size[0]); }, sun, like: [like] };
}
export const scenes: readonly KindScene<Thing, Copy>[] = [of('mere', 'eye', 'wax plates by a methane lake', { heightDeg: 20, azimuthDeg: 90 }, 'wild-worlds-images/worlds/mere-eye')];
