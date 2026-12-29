/** Tufts of the glacial valley, old straw to new grass, by photo-real `plant.rs` tuft and `valley.rs` tussocks: thin blades that lean out, bend over and tangle. Known to the kind like any small plant. */
import { TAU, mix, type V3 } from '../kit';
import { PLANTS } from './plants';

/** Shades between the two colours, each a sort of its own: a patch has one material. */
export const HILL = ['hill-tuft-0', 'hill-tuft-1', 'hill-tuft-2', 'hill-tuft-3'] as const;
/** Height that the meshes have, m; the maker's have about 1. */
export const HILL_HIGH = 0.17;
const STRAW: V3 = [0.215, 0.165, 0.082], GREEN: V3 = [0.085, 0.098, 0.030], BLADES = 46, PARTS = 5;
HILL.forEach((id, k) => {
  const t = k / (HILL.length - 1), refl = STRAW.map((x, i) => mix(x, GREEN[i]!, t)) as V3;
  // A dry blade lets little through, a green one as much as it sends back.
  PLANTS[id] = (M, R, m, f) => {
    const mat = m.thin(`hill tuft ${k}`, refl, refl.map(x => x * mix(0.35, 0.9, t)) as V3, 0.6), n = Math.round(BLADES / f), parts = f > 2 ? 3 : PARTS, bell = () => (R.u() + R.u() + R.u() + R.u() - 2) * 1.732;
    for (let i = 0; i < n; i++) {
      const a = R.u() * TAU, q = 0.30 * Math.sqrt(R.u()), b = a + 0.9 * bell(), lean = 0.25 + 0.75 * R.u(), l = 0.45 + 0.75 * R.u(), tone = 1 + 0.14 * bell(), out = [Math.cos(b), Math.sin(b)] as const, first = M.nv;
      for (let j = 0; j <= parts; j++) {
        const s = j / parts, along = l * lean * s * (0.35 + 0.75 * s), up = l * (s - 0.62 * lean * s * s), w = 0.017 * f ** 0.7 * (1 - 0.9 * s), c = (0.45 + 0.75 * s) * tone, H = HILL_HIGH;
        // Its flat side looks up and back, square to its own course.
        const du = l * lean * (0.35 + 1.5 * s), dz = l * (1 - 1.24 * lean * s), k = 1 / Math.hypot(du, dz), side: V3 = [-dz * k * out[0], -dz * k * out[1], du * k];
        for (const e of [-1, 1]) M.vert([(q * Math.cos(a) + out[0] * along - e * out[1] * w) * H, (q * Math.sin(a) + out[1] * along + e * out[0] * w) * H, up * H], side, (e + 1) / 2, s, [c, c, c], 0.3 + 0.7 * s);
      }
      for (let j = 0; j < parts; j++) { const o = first + 2 * j; M.tri(o, o + 1, o + 2, mat); M.tri(o + 1, o + 3, o + 2, mat); }
    }
  };
});
