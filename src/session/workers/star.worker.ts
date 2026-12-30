import { BoundedMap } from '../../core/memory/cache';
import { broken, succeeded } from '../../core/result';
import type { PointCache } from '../../search/distance/members';
import { HELD_DRAWS } from '../../search/distance/galaxy';
import type { GalaxyDraw } from '../galaxy/draw';
import type { DrawQuestion } from '../../search/distance/service';
import { blocksOf } from '../../search/distance/catalogue';
import { StarField } from '../../search/distance/field';
import { starAtAddress, type StarQuestion } from '../../search/distance/addressed';

const here = self;
const draws = new BoundedMap<number, GalaxyDraw>(HELD_DRAWS);
here.onmessage = ({ data }: MessageEvent<(DrawQuestion | StarQuestion) & PointCache & { id: number; draw?: GalaxyDraw; prior?: number; saveRoot?: boolean }>) => {
  if (data.draw) draws.set(data.id, data.draw);
  const draw = data.prior === undefined ? data.draw : draws.get(data.prior) ?? broken('Send the galaxy before referring to it.');
  if ('galaxy' in data) {
    const { params, galaxySeed, oldestGyr, galaxy, id } = data;
    const field = new StarField(params, galaxySeed, oldestGyr, true, draw);
    const block = blocksOf(field, galaxy).block(0, 0, 0, 0);
    const answer = block.ok ? succeeded({ ...field.stellarDraw(), base: block.value.stars }) : block;
    return here.postMessage({ id, answer });
  }
  const { id } = data;
  const cache = { root: data.root };
  const answer = starAtAddress(data, draw, cache);
  here.postMessage({ id, answer, root: data.saveRoot ? cache.root : undefined });
};
