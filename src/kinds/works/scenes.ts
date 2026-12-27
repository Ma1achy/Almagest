import { onSite, type KindScene } from '../../engine/scene';
import { type Copy, type Thing, item, shapesOf } from '../../makers/craft/laid/kind';
import { recordOf, worksMaker } from '../../makers/made/works/index';

/** The things of an old picture on a level site; the whole place, with its land and plants, is a scene of src/makers/made/works/stage.ts. */
function of(view: string, name: string, like: string): KindScene<Thing, Copy> {
  let made: ReturnType<typeof item>[] | undefined; const o = () => recordOf(view), v = () => o().view as { sun?: [number, number]; size?: [number, number] } | undefined;
  const a = () => o().to[0] * Math.PI / 180, e = () => o().to[1] * Math.PI / 180, size = () => v()?.size ?? [1600, 1000];
  return { name, like: [like], get items() { return made ??= shapesOf({ view }, worksMaker.scene({ view })).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l)); },
    get eye() { return [...o().at] as [number, number, number]; }, get to() { const [x, y, z] = o().at; return [x + Math.cos(a()) * Math.cos(e()), y + Math.sin(a()) * Math.cos(e()), z + Math.sin(e())] as [number, number, number]; },
    get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan((o().fov ?? 60) * Math.PI / 360) * size()[1]! / size()[0]!); }, sun: { heightDeg: 40, azimuthDeg: 235 } };
}
export const scenes: readonly KindScene<Thing, Copy>[] = [of('b-cottage', 'thatched cottage', 'buildings-images/cottage')];
