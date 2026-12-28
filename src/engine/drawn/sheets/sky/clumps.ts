// source: app23.js L282–297, ring knots and clumps.
import { OUTER_RING_Q, outerRingOf, ringROf, type Params } from '../../lines/params';
import { Draws } from '../../lines/rng';
import { Stream } from '../../lines/galaxy/streams';
import { armPhaseCpu, type Vec3 } from '../../lines/curves';
import type { Variation } from '../../lines/variation';

export const GroupKind = { ringKnots: 0, clump: 1 } as const;

export interface MarkGroup {
  kind: number;
  id: number;
  c: Vec3;
  s: number;
  count: number;
  rstars: number;
}

export const GROUP_INDEX = 1 << 24;
export const GROUP_STRIDE = 256;

export interface RingKnotPick {
  /** angle on the ring, radians */
  t: number;
  R: number;
  count: number;
}

export function markGroups(
  P: Params,
  V: Variation,
  key: number = P.seed,
  ringKnots?: readonly RingKnotPick[],
): MarkGroup[] {
  const out: MarkGroup[] = [];
  if (P.ring > 0.1 && !P.merger) {
    const nkc = Math.round(6 + 10 * P.ring);
    for (let kc = 0; kc < nkc; kc++) {
      const r = new Draws(key >>> 0, Stream.ringKnots, GROUP_INDEX + kc);
      const given = ringKnots?.[kc];
      const tk = given ? given.t : r.f32() * 6.2832;
      const Rk = given ? given.R : ringROf(P) * (1 + r.gauss() * 0.02);
      let count = given?.count ?? 0;
      if (!given) while (count < 5 + Math.floor(r.f32() * 8)) count++;
      out.push({
        kind: GroupKind.ringKnots,
        id: kc,
        c: [Rk * Math.cos(tk), Rk * Math.sin(tk), 0],
        s: 0.045,
        count,
        rstars: 1,
      });
    }
    const Ro = outerRingOf(P);
    if (Ro > 0) {
      const across = (P.seed & 1) === 0;
      const nko = Math.round(3 + 5 * P.ring);
      for (let j = 0; j < nko; j++) {
        const r = new Draws(key >>> 0, Stream.ringKnots, GROUP_INDEX + 4096 + j);
        const tk = r.f32() * 6.2832;
        const Rk = Ro * (1 + r.gauss() * 0.03);
        out.push({
          kind: GroupKind.ringKnots,
          id: nkc + j,
          c: [
            Rk * Math.cos(tk) * (across ? OUTER_RING_Q : 1),
            Rk * Math.sin(tk) * (across ? 1 : OUTER_RING_Q),
            0,
          ],
          s: 0.055,
          count: 4 + Math.floor(r.f32() * 6),
          rstars: 1,
        });
      }
    }
  }
  if ((P.arms >= 1 || P.irr > 0) && P.bulge < 0.9)
    V.clumps.forEach((cl, i) => {
      const k = i % Math.max(1, P.arms);
      const irr = P.irr > 0;
      const th0 = irr ? cl.t * 6.28 : armPhaseCpu(P, V, cl.R, k) + (2 * Math.PI * k) / P.arms;
      const cR = irr ? cl.R * 0.7 : cl.R;
      const c: Vec3 = [
        cR * Math.cos(th0) + (irr ? 0.5 * Math.cos(V.lopA) : 0),
        cR * Math.sin(th0) + (irr ? 0.5 * Math.sin(V.lopA) : 0),
        0,
      ];
      const r = new Draws(key >>> 0, Stream.clumps, GROUP_INDEX + i);
      let rstars = 0;
      if (P.starMix > 0.01 && r.f32() < 0.85)
        rstars = 1 + Math.floor(r.f32() * (1 + 3 * P.starMix));
      out.push({ kind: GroupKind.clump, id: i, c, s: cl.s, count: cl.n, rstars });
    });
  return out;
}
