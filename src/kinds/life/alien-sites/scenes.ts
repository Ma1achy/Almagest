import type { KindScene } from '../../../engine/run/things/scene';
import { onSite } from '../../../engine/run/things/scene';
import type { AlienId } from '../../../makers/life/alien/site-catalogue';
import { alienScene } from '../../../makers/life/alien/site-catalogue';
import { type Thing, item } from '../../../engine/simulate/things/laid-kind';
import type { Copy } from '../../../makers/built/craft/laid/shapes';
import { alienLaid } from '../../../makers/life/alien/maker';

function of(id: AlienId, cam: string | undefined, name: string, sun: KindScene['sun'], like: string): KindScene<Thing, Copy> {
  let made: ReturnType<typeof item>[] | undefined; const view = { id, ...cam && { cam } };
  return { name, get items() { return made ??= alienLaid(view).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l)); }, get eye() { return alienScene(view).view.eye; }, get to() { return alienScene(view).view.look; }, get fovDeg() { const { fov, size } = alienScene(view).view; return 360 / Math.PI * Math.atan(Math.tan(fov * Math.PI / 360) * size[1] / size[0]); }, sun, like: [like] };
}
export const scenes: readonly KindScene<Thing, Copy>[] = [of('mere', 'eye', 'wax plates by a methane lake', { heightDeg: 20, azimuthDeg: 90 }, 'wild-worlds-images/worlds/mere-eye')];
