import type { DrawQuestion } from '../../search/distance/service';
import { blocksOf } from '../../search/distance/catalogue';
import { failed, succeeded } from '../../core/result';
import { StarField } from '../../search/distance/field';
import { needsBranches } from '../../search/distance/members';
import { starAtAddress, type StarQuestion } from '../../search/distance/addressed';
import type { NumberedStar } from '../galaxy/numbered-star';

self.onmessage = ({ data }: MessageEvent<NumberedStar | (DrawQuestion & { id: number }) | (StarQuestion & { id?: number })>) => {
  if ('galaxy' in data) {
    const { params, galaxySeed, oldestGyr, galaxy, id } = data;
    const field = new StarField(params, galaxySeed, oldestGyr, true);
    const block = blocksOf(field, galaxy).block(0, 0, 0, 0);
    const answer = block.ok ? succeeded({ ...field.stellarDraw(), base: block.value.stars }) : block;
    return self.postMessage({ id, answer });
  }
  if ('address' in data) {
    const answer = starAtAddress(data);
    if (data.id !== undefined) return self.postMessage({ id: data.id, answer });
    return self.postMessage(answer.ok ? succeeded(answer.value.star) : answer);
  }
  const { params, galaxySeed, star } = data;
  if (needsBranches(star)) return self.postMessage(failed({ kind: 'no-worker', why: 'Not in yet: the galaxy address, universe seed and date for this star.' }));
  const found = new StarField(params, galaxySeed, Infinity, true).drawn(star);
  self.postMessage(found ? succeeded(found) : failed({ kind: 'no-star' }));
};
