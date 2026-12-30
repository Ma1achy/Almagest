import type { DrawQuestion } from '../../search/distance/service';
import { blocksOf } from '../../search/distance/catalogue';
import { succeeded } from '../../core/result';
import { StarField } from '../../search/distance/field';
import { starAtAddress, type StarQuestion } from '../../search/distance/addressed';

const here = self;
here.onmessage = ({ data }: MessageEvent<(DrawQuestion | StarQuestion) & { id: number }>) => {
  if ('galaxy' in data) {
    const { params, galaxySeed, oldestGyr, galaxy, id } = data;
    const field = new StarField(params, galaxySeed, oldestGyr, true);
    const block = blocksOf(field, galaxy).block(0, 0, 0, 0);
    const answer = block.ok ? succeeded({ ...field.stellarDraw(), base: block.value.stars }) : block;
    return here.postMessage({ id, answer });
  }
  const { id } = data;
  here.postMessage({ id, answer: starAtAddress(data) });
};
