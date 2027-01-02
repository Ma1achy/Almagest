import { Dice } from '../../../../../core/random/dice';
import type { Millimetres } from '../../../../../core/units';
import { between, lidCurve, marginAt, toView } from './margins';
import type { EyeRecord, EyeState, LashRecord, Pair } from './record';

export const LASH_PIECES = 8;

export interface LashPiece {
  readonly at: readonly [number, number, number];
  readonly along: readonly [number, number, number];
  readonly lengthMm: Millimetres;
  readonly radiiMm: Pair;
  readonly lid: number;
  readonly lash: number;
}

interface Strand {
  readonly rootMm: Millimetres;
  readonly riseMm: Millimetres;
  readonly hangsMm: Millimetres;
  readonly radiusMm: Millimetres;
  readonly turn: number;
  readonly curl: number;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const FANNED_OUT_MM = 7;

function shareAt(shares: readonly Pair[], alongMm: Millimetres): number {
  const next = shares.findIndex(([at]) => at > alongMm);
  if (next === 0) return shares[0]![1];
  if (next < 0) return shares.at(-1)![1];
  const [a, from] = shares[next - 1]!, [b, to] = shares[next]!;
  return between(from, to, (alongMm - a) / (b - a));
}

// source: Engiscope's law of a lash: grown at even places with some wander, drawn to the middle of its clump, hanging .75 to 1.25 of the lid's length, fanned out from the middle of the lid
function strandsOf(lashes: LashRecord, seed: number): readonly Strand[] {
  const dice = new Dice(seed, 0x6a1f9c23), [from, to] = lashes.reachMm, apart = (to - from) / lashes.follicles;
  const clumps = Array.from({ length: Math.ceil((to - from) / lashes.clumpMm) }, (_, k) => from + lashes.clumpMm * (k + 0.5 + 0.6 * (dice.one() - 0.5)));
  const strands: Strand[] = [];
  for (let i = 0; i < lashes.follicles; i++) {
    const own = from + (i + 0.5 + 1.6 * (dice.one() - 0.5)) * apart;
    const clump = clumps.reduce((best, one) => (Math.abs(one - own) < Math.abs(best - own) ? one : best)) + 0.22 * (dice.one() - 0.5);
    const rootMm = between(own, clump, 0.85 * lashes.clump), outward = Math.max(-1, Math.min(1, rootMm / FANNED_OUT_MM));
    const strand = {
      rootMm, riseMm: lashes.rowStepMm * dice.below(lashes.rows),
      hangsMm: lashes.hangsMm * shareAt(lashes.shares, rootMm) * (0.75 + 0.5 * dice.one()),
      turn: radians(lashes.fanDeg) * outward * (0.7 + 0.6 * dice.one()) + radians(lashes.strayDeg) * (2 * dice.one() - 1),
      radiusMm: 0.5 * lashes.diameterMm * (0.8 + 0.4 * dice.one()), curl: Math.min(1, lashes.curl * (0.7 + 0.6 * dice.one())),
    };
    if (dice.one() < lashes.grown) strands.push(strand);
  }
  return strands;
}

// source: a parabola through the root; whatever its curl, its lowest place lies hangsMm from the margin
function strandPoint({ rootMm, hangsMm, turn, curl }: Strand, marginMm: Millimetres, t: number): Pair {
  const back = Math.sqrt(curl), down = hangsMm * (2 * (1 + back) * t * (1 - t) + (1 - curl) * t * t);
  const aside = 0.22 * curl * hangsMm * t * t * (rootMm >= 0 ? 1 : -1);
  return [rootMm + Math.sin(turn) * down + Math.cos(turn) * aside, marginMm - Math.cos(turn) * down + Math.sin(turn) * aside];
}

const taper = (t: number) => { const x = Math.min(1, Math.max(0, (t - 0.4) / 0.6)); return 1 - 0.7 * x * x * (3 - 2 * x); };

export function lashPieces(eye: EyeRecord, state: EyeState): readonly LashPiece[] {
  return eye.lids.flatMap((lid, index) => {
    const lashes = lid.lashes;
    if (!lashes) return [];
    const curve = lidCurve(eye.lids, index, state);
    return strandsOf(lashes, eye.seed + index * 7919).flatMap((strand, lash) => {
      const marginMm = marginAt(curve, strand.rootMm).inner[1] + strand.riseMm;
      const points = Array.from({ length: LASH_PIECES + 1 }, (_, k) => toView(lid, ...strandPoint(strand, marginMm, k / LASH_PIECES)));
      return points.slice(1).map((b, k): LashPiece => {
        const a = points[k]!, lengthMm = Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1]));
        return {
          at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, lashes.beforePupilMm], along: [(b[0] - a[0]) / lengthMm, (b[1] - a[1]) / lengthMm, 0],
          lengthMm, radiiMm: [strand.radiusMm * taper(k / LASH_PIECES), strand.radiusMm * taper((k + 1) / LASH_PIECES)], lid: index, lash: index * 1000 + lash,
        };
      });
    });
  });
}
