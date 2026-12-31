import { attempt, succeeded } from '../../core/result';
import { catalogueAt, starPath } from '../../search/distance/addressed';
import { blocksOf } from '../../search/distance/catalogue';
import { StarField } from '../../search/distance/field';
import type { RootAsk, TreeAsk } from './catalogue-plan';

export function stellarRoot({ question, draw, young }: RootAsk) {
  const path = starPath(question);
  if (!path.ok) return path;
  const catalogue = catalogueAt(question.seed, question.how, path.value.now, question.moment);
  const field = catalogue.model(path.value.home, draw);
  if (!field.ok) return field;
  const result = field.value.root(young);
  if (!result.ok) return result;
  const { positions, rest } = result.value;
  return succeeded({ rest, positions: { ...positions, atPc: positions.atPc.slice() } });
}

export function preparedDraw({ question, draw }: TreeAsk) {
  const { params, galaxySeed, oldestGyr, galaxy } = question;
  const field = new StarField(params, galaxySeed, oldestGyr, true, draw);
  const block = blocksOf(field, galaxy).block(0, 0, 0, 0);
  if (!block.ok) return block;
  return attempt(() => structuredClone({ ...field.stellarDraw(), base: block.value.stars }),
    cause => ({ kind: 'not-loaded', face: 'star-tree', why: String(cause) } as const));
}
