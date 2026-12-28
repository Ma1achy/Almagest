import '../../../makers/life/alien/ossar/code';
import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { type Thing, item } from '../../../engine/simulate/things/laid-kind';
import type { Copy } from '../../../makers/built/craft/laid/shapes';
import { CAST_PLACES } from '../../../makers/life/flora/forest/elsewhere';
import { heightAt } from '../../../makers/life/fauna/cast/land';
import type { OssarView } from '../../../makers/life/alien/ossar';
import { ossarLaid } from './index';

function seen(v: OssarView, sun: KindScene['sun']): KindScene<Thing, Copy> {
  const c = () => CAST_PLACES[v]!().seen!, up = (p: readonly number[]) => [p[0]!, p[1]!, p[2]! + heightAt('ossar-town', c().eye[0], c().eye[1])] as [number, number, number]; let made: ReturnType<typeof item>[] | undefined;
  return { name: v, heavy: true, like: [`dinosaurs-images/finished/${v}`], sun, get items() { return made ??= ossarLaid(v).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l)); }, get eye() { return up(c().eye); }, get to() { return up(c().look); }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(c().fov * Math.PI / 360) * 9 / 16); } };
}
const yard = seen('ossar-town', { heightDeg: 21, azimuthDeg: (90 - 205 + 360) % 360 }); delete yard.heavy;
export const scenes: readonly KindScene<Thing, Copy>[] = [yard, seen('ossar-hall', { heightDeg: 52, azimuthDeg: (90 - 285 + 360) % 360 })];
