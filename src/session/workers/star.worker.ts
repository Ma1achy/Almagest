import { BoundedMap } from '../../core/memory/cache';
import { broken } from '../../core/result';
import type { PointCache } from '../../search/distance/members';
import { HELD_DRAWS } from '../../search/distance/galaxy';
import type { GalaxyDraw } from '../galaxy/draw';
import type { DrawQuestion } from '../../search/distance/service';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import { preparedDrawSteps } from './stellar-work';
import { starAtAddress, type StarQuestion } from '../../search/distance/addressed';

const here = self;
const draws = new BoundedMap<number, GalaxyDraw>(HELD_DRAWS);
here.onmessage = ({ data }: MessageEvent<(DrawQuestion | StarQuestion) & PointCache & { id: number; draw?: GalaxyDraw; prior?: number; saveRoot?: boolean }>) => {
  if (data.draw) draws.set(data.id, data.draw);
  const draw = data.prior === undefined ? data.draw : draws.get(data.prior) ?? broken('Send the galaxy before referring to it.');
  if ('galaxy' in data) {
    return here.postMessage({ id: data.id, answer: atOnce(preparedDrawSteps({ question: data, draw })) });
  }
  const { id } = data;
  const cache = { root: data.root };
  const answer = starAtAddress(data, draw, cache);
  here.postMessage({ id, answer, root: data.saveRoot ? cache.root : undefined });
};
