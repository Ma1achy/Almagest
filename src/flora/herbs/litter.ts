/** Fallen leaves in patches 1.5 m wide, by living-ground/plants.ts `litter` and place.ts `lying`: `litter-oak` under a wood in leaf, `fallen-oak` in its autumn. Known to the kind like any small plant. */
import { leafColour, season } from '../../engine/matter/pigment';
import { Rand, Scene, TAU, UNIT, type V3, along, cross, noise, tube, unit } from '../kit';
import { leaf } from '../leaf';
import { SPECIES } from '../old/species';
import '../old/flora';
import '../old/more';
import '../old/more-places';
import { PLANTS, ring, stone } from './plants';

/** The trees whose leaves can lie about. */
export const SHEDS = ['oak', 'birch', 'maple', 'beech', 'linden', 'ash', 'alder', 'willow'] as const;
/** Trees that shed all year, by whose leaves the litter of generated worlds goes too (`shedOf`): their litter alone, for they have no autumn. Not of `SHEDS`, by which places that somebody drew are laid. */
export const ALWAYS = ['kapok', 'banana', 'fig', 'mahogany', 'eucalyptus'] as const;
const SIDE = 1.5, DRY = leafColour({ chl: 0.5, car: 2, ant: 2, brown: 0.35 });
for (const id of [...SHEDS, ...ALWAYS]) for (const late of (SHEDS as readonly string[]).includes(id) ? [false, true] : [false]) PLANTS[`${late ? 'fallen' : 'litter'}-${id}`] = (M, R0, m, f) => {
  const S = SPECIES[id]!, l = S.leaf, turned = (a: number) => leafColour(season(S.pigment, a, S.red ?? 0)), put = (n: string, c: ReturnType<typeof leafColour>) => m.thin(n, [...c.refl], [...c.tran], S.gloss ?? 0.45);
  const old = put(`old ${id} leaf`, turned(0.92)), dry = m.thin('dry leaf', [...DRY.refl], DRY.tran.map(x => 0.4 * x) as V3, 0.8), mats = [old, dry, dry, late ? put(`turned ${id} leaf`, turned(0.68)) : dry];
  const k = Math.max(0.03, Math.min(l.L, 0.2)), whole = Math.min(900, Math.round(1.25 / Math.max(0.0009, Math.min(l.L, 0.2) ** 2 * (l.shape === 'fan' ? 0.75 : l.W / l.L * 0.7)))), n = Math.max(8, Math.round(whole / f)), big = Math.sqrt(whole / n), R = new Rand(Math.floor(R0.u() * 1e6) * 31 + 1);
  for (let i = 0; i < n; i++) {
    const a = R.u() * TAU, t = 0.55 + 0.7 * R.u(), up = unit([R.u() - 0.5, R.u() - 0.5, 1.1]);
    leaf(M, l.shape === 'feather' ? { shape: 'ovate', L: 0.03, W: 0.014, fold: 0.5, curl: 1 } : { ...l, L: k, W: l.W * k / l.L, fold: 0.55 * (R.u() - 0.2), curl: 1.8 * (R.u() - 0.25), stalk: 0.2 }, along(unit(cross(up, ring(a))), up, [(R.u() - 0.5) * SIDE, (R.u() - 0.5) * SIDE, 0.004 + 0.022 * R.u()]), mats[Math.floor(R.u() * mats.length)]!, (0.75 + 0.45 * R.u()) * big, [t * 1.05, t, t * 0.95], f > 1 ? 1 : 0);
  }
};
/** A stone of the old maker (plants.ts `stone`), with fewer faces the farther off. */
PLANTS.stone = (M, R, m, f) => {
  const sc = new Scene(), from = M.nt;
  stone(sc, Math.floor(7 * R.u()), R.u(), Math.max(4, Math.round(28 / f)));
  M.add(sc.mesh[0]!, UNIT);
  for (let i = from; i < M.nt; i++) M.m[i] = m.stone;
};
/** A breathing root of a mangrove, by the old maker (old/more.ts `pegs`). */
PLANTS.peg = (M, R, m, f) => {
  const k = Math.floor(5 * R.u()), h = 0.10 + 0.04 * k;
  tube(M, [0, 1, 2, 3, 4, 5].map(i => [0.012 * noise(i * 0.8, k, 1, 3), 0.012 * noise(i * 0.8, k, 5, 3), h * i / 5 - 0.03] as V3), [1, 0.95, 0.9, 0.8, 0.62, 0.3].map(v => v * 0.0065), f > 1 ? 4 : 7, m.skin('peg', [0.105, 0.085, 0.062], 0.85), { cap: true });
};
