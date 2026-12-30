import { Dice } from '../../../../../core/random/dice';
import { between, lidHeightMm, marginAt, toView } from './margins';
import type { EyeRecord, EyeState, LashRecord, LidRecord } from './record';

export const LASH_PIECES = 14;

export interface LashPiece {
  readonly at: readonly [number, number, number];
  readonly along: readonly [number, number, number];
  readonly lengthMm: number;
  readonly radiusMm: number;
  readonly lid: number;
  readonly lash: number;
}

interface Strand {
  readonly rootMm: number;
  readonly row: number;
  readonly lengthMm: number;
  readonly radiusMm: number;
  readonly yaw: number;
  readonly leave: number;
  readonly curl: number;
  readonly group: number;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

function strandsOf(lashes: LashRecord, seed: number): readonly Strand[] {
  const dice = new Dice(seed, 0x6a1f9c23);
  const [from, to] = lashes.reachMm;
  const strands: Strand[] = [];
  let group = 0, left = 0;
  for (let i = 0; i < lashes.count; i++) {
    if (left === 0) { group++; left = 2 + dice.below(4); }
    left--;
    const even = (i + 0.5) / lashes.count;
    const rootMm = between(from, to, even) + dice.normal() * 0.35 * ((to - from) / lashes.count);
    const reach = (rootMm - lashes.longestAt) / (rootMm < lashes.longestAt ? from - lashes.longestAt : to - lashes.longestAt);
    const lengthMm = lashes.lengthMm * (1.16 - 0.52 * reach * reach) * Math.exp(dice.normal() * 0.13);
    const crossed = dice.one() < lashes.crossed ? (dice.one() < 0.5 ? -1 : 1) * radians(18 + 22 * dice.one()) : 0;
    const strand = {
      rootMm, row: i % lashes.rows + dice.normal() * 0.18, lengthMm, group,
      radiusMm: 0.5 * lashes.diameterMm * Math.exp(dice.normal() * 0.12),
      yaw: radians(lashes.fanDeg) * (rootMm / Math.max(Math.abs(from), Math.abs(to))) + dice.normal() * radians(4) + crossed,
      leave: radians(lashes.leaveDeg + dice.normal() * 6), curl: radians(lashes.curlDeg) * Math.exp(dice.normal() * 0.18),
    };
    if (dice.one() >= lashes.missing) strands.push(strand);
  }
  return strands;
}

function strandPoint(lid: LidRecord, lashes: LashRecord, strand: Strand, heightMm: number, share: number) {
  const { inner, outward } = marginAt(lid, heightMm, strand.rootMm);
  const depth = lid.thicknessMm - 0.12 - lashes.rowStepMm * strand.row;
  const upLength = Math.hypot(outward[1], outward[2]);
  const up = [0, outward[2] / upLength, -outward[1] / upLength] as const;
  let forward = 0, rise = 0;
  const steps = 12, piece = (strand.lengthMm * share) / steps;
  for (let i = 0; i < steps; i++) {
    const done = ((i + 0.5) / steps) * share;
    const angle = strand.leave + strand.curl * done ** 1.25;
    forward += Math.cos(angle) * piece;
    rise += Math.sin(angle) * piece;
  }
  const side = Math.sin(strand.yaw) * forward, ahead = Math.cos(strand.yaw) * forward;
  return [
    inner[0] + depth * outward[0] + side,
    inner[1] + depth * outward[1] + ahead * outward[1] / upLength + rise * up[1],
    inner[2] + depth * outward[2] + ahead * outward[2] / upLength + rise * up[2],
  ] as const;
}

export function lashPieces(eye: EyeRecord, state: EyeState): readonly LashPiece[] {
  const pieces: LashPiece[] = [];
  eye.lids.forEach((lid, lidIndex) => {
    const lashes = lid.lashes;
    if (!lashes) return;
    const heightMm = lidHeightMm(lid, state);
    const strands = strandsOf(lashes, eye.seed + lidIndex * 7919);
    const tips = strands.map(strand => strandPoint(lid, lashes, strand, heightMm, 1));
    const sums = new Map<number, [number, number, number, number]>();
    strands.forEach((strand, i) => {
      const sum = sums.get(strand.group) ?? [0, 0, 0, 0];
      for (let axis = 0; axis < 3; axis++) sum[axis]! += tips[i]![axis]!;
      sum[3]++;
      sums.set(strand.group, sum);
    });
    strands.forEach((strand, i) => {
      const tip = tips[i]!, sum = sums.get(strand.group)!;
      const pull = tip.map((x, axis) => (sum[axis]! / sum[3] - x) * lashes.clump);
      const points = Array.from({ length: LASH_PIECES + 1 }, (_, k) => {
        const share = k / LASH_PIECES, point = strandPoint(lid, lashes, strand, heightMm, share);
        const [x, y] = toView(lid, point[0] + pull[0]! * share ** 2, point[1] + pull[1]! * share ** 2);
        return [x, y, point[2] + pull[2]! * share ** 2] as const;
      });
      for (let k = 0; k < LASH_PIECES; k++) {
        const a = points[k]!, b = points[k + 1]!;
        const lengthMm = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const share = (k + 0.5) / LASH_PIECES;
        pieces.push({
          at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
          along: [(b[0] - a[0]) / lengthMm, (b[1] - a[1]) / lengthMm, (b[2] - a[2]) / lengthMm],
          lengthMm, radiusMm: strand.radiusMm * (1 - 0.86 * share ** 2.2), lid: lidIndex, lash: i,
        });
      }
    });
  });
  return pieces;
}
