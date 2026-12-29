import { sub } from '../../core/math/vec';
import { AU_M, type Sphere } from '../../engine/simulate/worlds/scene';
import { ovalOf } from '../../kinds/cosmos/aurora/magnetism';
import type { OwnGlobe } from '../../makers/cosmos/aurora/curtains';
import { magnetOf, mayShine } from '../../makers/land/planet-sites/living/of-body';
import { luminosity, type Body, type StarSystem, type Vector3 } from '../../universe/systems/record';
import type { Axes } from './placement';

const ovals = new WeakMap<Body, { key: string; made: OwnGlobe | null }>();
export function fieldPart(s: StarSystem, b: Body, suns: readonly Body[], to: readonly number[] | null, [x, y, z]: Readonly<Axes>): Pick<Sphere, 'aurora'> {
  if (!to || !suns.length || !mayShine(b)) return {};
  const way = [x, y, z].map(r => r[0]! * to[0]! + r[1]! * to[1]! + r[2]! * to[2]!), turn = Math.round(Math.atan2(way[1]!, way[0]!) / Math.PI * 12), up = Number(way[2]!.toFixed(2)), key = `${turn},${up}`, had = ovals.get(b); if (had?.key === key) return had.made ? { aurora: { globe: had.made } } : {};
  const a = turn * Math.PI / 12, r = Math.sqrt(Math.max(0, 1 - up * up)), watts = suns.reduce((q, k) => q + luminosity(k), 0), made = ovalOf(magnetOf(s, b, watts, Math.hypot(...to) / AU_M), [r * Math.cos(a), r * Math.sin(a), up]);
  ovals.set(b, { key, made }); return made ? { aurora: { globe: made } } : {};
}
export function sub3(pos: (id: string) => Vector3, b: Body, suns: readonly Body[]): Vector3 | null {
  const k = [...suns].sort((p, q) => luminosity(q) - luminosity(p))[0];
  if (!k) return null;
  return sub(pos(k.id), pos(b.id));
}
