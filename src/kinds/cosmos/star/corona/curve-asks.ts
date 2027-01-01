import { mulberry32 } from '../../../../core/random/mulberry';
import { gaussian } from '../../../../core/random/scene';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import type { Draw } from '../../../../makers/cosmos/magnetism/star/sun-groups';
import { curtain, curtainSteps, fibrils, fibrilsSteps, spiculesSteps, type Curtain, type CurveEye, type Curves, type FibrilEye, type SpiculeStar } from './curves';

export type CurveAsk = { readonly seed: number; readonly points: number } & (
  | { readonly of: 'fibrils'; readonly star: Parameters<typeof fibrils>[0]; readonly eye: FibrilEye; readonly per: number; readonly most: number }
  | { readonly of: 'spicules'; readonly star: SpiculeStar; readonly eye: CurveEye; readonly reach: number }
  | { readonly of: 'curtain'; readonly star: Parameters<typeof curtain>[0]; readonly curtain: Curtain });

function seededDraw(seed: number): Draw {
  const u = mulberry32((Math.imul(seed, 0x9e3779b1) ^ 0x5bd1e995) >>> 0);
  return { u, n: () => gaussian(u) };
}

export function* curvesSteps(ask: CurveAsk): Generator<void, Curves> {
  const draw = seededDraw(ask.seed);
  switch (ask.of) {
    case 'fibrils': return yield* fibrilsSteps(ask.star, ask.eye, draw, ask.per, ask.points, ask.most);
    case 'spicules': return yield* spiculesSteps(ask.star, ask.eye, draw, ask.reach, ask.points);
    case 'curtain': return yield* curtainSteps(ask.star, { ...ask.curtain, points: ask.points }, draw);
  }
}

export const curvesOf = (ask: CurveAsk): Curves => atOnce(curvesSteps(ask));
