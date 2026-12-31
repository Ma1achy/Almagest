import type { Item } from '../../../../makers/shared/records/things';
import { NONE, materialRow, type MaterialRow, type Vector3 } from '../../../../core/physics/matter/types';
import { TURNED } from '../../../../core/physics/matter/substances/leaves';
import { season } from '../../../../core/physics/light/colour/pigment';
import { leafMix, paintMix, type Mixed } from '../../../../core/physics/matter/substances/wild';
import { isWild } from '../../../../makers/life/flora/trees/wild';
import { LEAF_M, hasSubstance, substance } from '../../../../core/physics/matter/substances/index';
import { TREES, tipPaint } from '../../../../makers/life/flora/trees/all';
import type { FormKey } from './form';
import { partsOf, wholeOf, type Part } from './parts';
import { handOverM } from './sown';
import { tallOf } from './height';

export interface Tree { form: FormKey; turned?: number; size: number; own: number; reachM: number; tallM: number; seenM: number; crown: Vector3; thickM: number; open?: number }
interface Matter { leaf: MaterialRow; twig: MaterialRow; ridge: MaterialRow; furrow: MaterialRow; crust: MaterialRow; moss: MaterialRow; tip: MaterialRow }

const LOG_SEEN = 25;
const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
const MATTER = new Map<string, Matter>([['oak', { leaf: { ...of('oak leaf', 0.35), thickM: LEAF_M }, twig: of('oak bark', 0.5), ridge: of('oak bark', 0.5), furrow: of('oak furrow', 0.6), crust: of('bark crust', 0.5), moss: of('moss', 0.8), tip: of('oak bark', 0.5) }]]);
const mixed = (m: Mixed, rough: number): MaterialRow => {
  const s = (i: number) => (m.ids[i] ? substance(m.ids[i]!) : NONE);
  return materialRow({ sub: [s(0), s(1), s(2), s(3)], share: [m.share[0] ?? 0, m.share[1] ?? 0, m.share[2] ?? 0, m.share[3] ?? 0], rough });
};
function wildMatter(id: string, turned: number): Matter {
  const S = TREES[id]!, { bark: b } = S, leaf = { ...mixed(leafMix(season(S.pigment, S.evergreen ? 0 : turned / 8, S.red ?? 0)), S.gloss ?? 0.45), thickM: LEAF_M }, tip = tipPaint(S);
  const twig = mixed(paintMix([0.6 * b.top[0] + 0.4 * b.low[0], 0.6 * b.top[1] + 0.4 * b.low[1], 0.6 * b.top[2] + 0.4 * b.low[2]]), 0.7);
  return { leaf, twig, ridge: mixed(paintMix(b.top), 0.8), furrow: mixed(paintMix(b.low), 0.8), crust: mixed(paintMix(b.odd), 0.8), moss: of('moss', 0.8), tip: tip?.tran ? { ...mixed(paintMix(tip.refl, true), tip.rough), thickM: LEAF_M } : tip ? mixed(paintMix(tip.refl), tip.rough) : twig };
}
export function matterOf(id: string, turned = 0): Matter {
  if (isWild(id) || id !== 'oak' && !hasSubstance(`tree ${TREES[id]!.paint ?? id} leaf`)) { const k = `${id},${turned}`; let m = MATTER.get(k); if (!m) MATTER.set(k, m = wildMatter(id, turned)); return m; }
  if (turned && !TREES[id]!.evergreen) {
    const key = `${id},${turned}`, had = MATTER.get(key);
    if (had) return had;
    const k = Math.min(Math.max(turned, TURNED[0]), TURNED[TURNED.length - 1]!), late = { ...matterOf(id), leaf: { ...of(`tree ${TREES[id]!.paint ?? id} leaf, ${k} of 8`, TREES[id]!.gloss ?? 0.45), thickM: LEAF_M } };
    MATTER.set(key, late);
    return late;
  }
  let m = MATTER.get(id);
  if (!m) { const S = TREES[id]!, own = (part: string, rough: number) => of(`tree ${S.paint ?? id} ${part}`, rough), tip = tipPaint(S); MATTER.set(id, m = { leaf: { ...own('leaf', S.gloss ?? 0.45), thickM: LEAF_M }, twig: own('twig', 0.7), ridge: own('top', 0.8), furrow: own('low', 0.8), crust: own('odd', 0.8), moss: of('moss', 0.8), tip: tip ? { ...own('tip', tip.rough), ...tip.tran && { thickM: LEAF_M } } : own('twig', 0.7) }); }
  return m;
}
// source: old hot springs, lands/springs.ts snagMatter; wood bleached by the sun, dark in its checks, white sinter where silica dried on it
const WEATHERED: Matter = { leaf: of('bleached wood', 0.8), twig: of('bleached wood', 0.8), ridge: of('bleached wood', 0.8), furrow: of('checked wood', 0.8),
  crust: of('white sinter', 0.7), moss: of('moss', 0.8), tip: of('bleached wood', 0.8) };
// source: cloud/living-places adea8756b living-ground/tree.ts ready, the leaf's vein pattern, its number of veins and its share of sick spots
export function veinsOf(species: string, turned = 0): Vector3 {
  const { shape } = TREES[species]!.leaf, late = TREES[species]!.evergreen ? 0 : turned / 8;
  const pattern = shape === 'needle' ? 0 : shape === 'feather' || shape === 'linear' ? 2 : shape === 'fan' ? 3 : 1;
  return [pattern, shape === 'linear' ? 3 : shape === 'fan' ? 6 : 9, 0.24 + 0.35 * late];
}
export const matterIn = (form: { species: string; weathered?: object }, turned = 0): Matter => form.weathered ? WEATHERED : matterOf(form.species, turned);
export function treeAt(n: number, place: Item<Tree>['place'], form: FormKey, size: number, own: number, turned = 0, open = 1, whole = false, parts = whole ? wholeOf(form) : partsOf(form)): Item<Tree, Part> {
  const { form: same, pieces, groups, reachM, crown, thickM } = parts;
  const tallM = tallOf(form) * size;
  return { n, place, ...whole && { whole }, data: { form: same, ...turned && { turned }, ...open < 1 && { open }, size, own, reachM: reachM * size * 1.02, tallM, seenM: form.log ? LOG_SEEN * form.log.L : handOverM(tallM), crown, thickM }, pieces, groups, size };
}
