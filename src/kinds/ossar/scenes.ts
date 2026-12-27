import '../../makers/alien/ossar/code';
import { onSite, type KindScene } from '../../engine/scene';
import { type Copy, type Thing, item } from '../../makers/craft/laid/kind';
import { CAST_PLACES } from '../../makers/flora/forest/elsewhere';
import { heightAt } from '../../makers/fauna/cast/land';
import type { OssarView } from '../../makers/alien/ossar';
import { ossarLaid } from './index';

/** The houses alone on a level site; the whole place, with its ground, wood and people, is a world of src/makers/fauna/cast/worlds.ts. */
function seen(v: OssarView, sun: KindScene['sun']): KindScene<Thing, Copy> {
  const c = () => CAST_PLACES[v]!().seen!, up = (p: readonly number[]) => [p[0]!, p[1]!, p[2]! + heightAt('ossar-town', c().eye[0], c().eye[1])] as [number, number, number]; let made: ReturnType<typeof item>[] | undefined;
  return { name: v, heavy: true, like: [`dinosaurs-images/finished/${v}`], sun, get items() { return made ??= ossarLaid(v).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l)); }, get eye() { return up(c().eye); }, get to() { return up(c().look); }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(c().fov * Math.PI / 360) * 9 / 16); } };
}
const yard = seen('ossar-town', { heightDeg: 21, azimuthDeg: (90 - 205 + 360) % 360 }); delete yard.heavy;
export const scenes: readonly KindScene<Thing, Copy>[] = [yard, seen('ossar-hall', { heightDeg: 52, azimuthDeg: (90 - 285 + 360) % 360 })];
