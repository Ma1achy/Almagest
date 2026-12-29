/** Fallen leaves in patches 1.5 m wide, by living-ground/plants.ts `litter` and place.ts `lying`: `litter-oak` under a wood in leaf, `fallen-oak` in its autumn. Known to the kind like any small plant. */
import { leafColour, season } from '../../engine/matter/pigment';
import { Rand, TAU, type V3, along, cross, unit } from '../kit';
import { leaf } from '../leaf';
import { SPECIES } from '../trees/species';
import '../trees/more';
import { PLANTS, ring } from './plants';

/** The trees whose leaves can lie about. */
export const SHEDS = ['oak', 'birch', 'maple', 'beech', 'linden', 'ash', 'alder', 'willow'] as const;
const SIDE = 1.5, DRY = leafColour({ chl: 0.5, car: 2, ant: 2, brown: 0.35 });
for (const id of SHEDS) for (const late of [false, true]) PLANTS[`${late ? 'fallen' : 'litter'}-${id}`] = (M, R0, m, f) => {
  const S = SPECIES[id]!, l = S.leaf, turned = (a: number) => leafColour(season(S.pigment, a, S.red ?? 0)), put = (n: string, c: ReturnType<typeof leafColour>) => m.thin(n, [...c.refl], [...c.tran], S.gloss ?? 0.45);
  const old = put(`old ${id} leaf`, turned(0.92)), dry = m.thin('dry leaf', [...DRY.refl], DRY.tran.map(x => 0.4 * x) as V3, 0.8), mats = [old, dry, dry, late ? put(`turned ${id} leaf`, turned(0.68)) : dry];
  const k = Math.max(0.03, Math.min(l.L, 0.2)), whole = Math.min(900, Math.round(1.25 / Math.max(0.0009, Math.min(l.L, 0.2) ** 2 * (l.shape === 'fan' ? 0.75 : l.W / l.L * 0.7)))), n = Math.max(8, Math.round(whole / f)), big = Math.sqrt(whole / n), R = new Rand(Math.floor(R0.u() * 1e6) * 31 + 1);
  for (let i = 0; i < n; i++) {
    const a = R.u() * TAU, t = 0.55 + 0.7 * R.u(), up = unit([R.u() - 0.5, R.u() - 0.5, 1.1]);
    leaf(M, l.shape === 'feather' ? { shape: 'ovate', L: 0.03, W: 0.014, fold: 0.5, curl: 1 } : { ...l, L: k, W: l.W * k / l.L, fold: 0.55 * (R.u() - 0.2), curl: 1.8 * (R.u() - 0.25), stalk: 0.2 }, along(unit(cross(up, ring(a))), up, [(R.u() - 0.5) * SIDE, (R.u() - 0.5) * SIDE, 0.004 + 0.022 * R.u()]), mats[Math.floor(R.u() * mats.length)]!, (0.75 + 0.45 * R.u()) * big, [t * 1.05, t, t * 0.95], f > 1 ? 1 : 0);
  }
};
