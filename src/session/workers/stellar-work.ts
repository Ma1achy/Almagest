import { attempt, succeeded } from '../../core/result';
import { catalogueAt, starPath } from '../../search/distance/addressed';
import { StarField } from '../../search/distance/field';
import { catalogueStar } from '../../search/distance/reading';
import type { PreparedStars } from '../../search/distance/stellar-index';
import type { TreeStar } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { RootAsk, TreeAsk } from './catalogue-plan';

export function* stellarRootSteps({ question, draw, young }: RootAsk) {
  const path = starPath(question);
  if (!path.ok) return path;
  const catalogue = catalogueAt(question.seed, question.how, path.value.now, question.moment);
  const field = catalogue.model(path.value.home, draw);
  if (!field.ok) return field;
  yield;
  const result = yield* field.value.rootSteps(young);
  if (!result.ok) return result;
  const { positions, rest } = result.value;
  return succeeded({ rest, positions: { ...positions, atPc: positions.atPc.slice() } });
}

const STARS_A_STEP = 1024;

export function* preparedDrawSteps({ question, draw }: TreeAsk) {
  const { params, galaxySeed, oldestGyr, galaxy } = question;
  const field = new StarField(params, galaxySeed, oldestGyr, true, draw);
  const base: TreeStar[] = [], { unitPc } = field;
  yield;
  for (const star of field.brightStars()) {
    base.push({ ...catalogueStar(galaxy, unitPc, star) });
    if (!(base.length % STARS_A_STEP)) yield;
  }
  return attempt((): PreparedStars => ({ ...structuredClone(field.stellarDraw()), base }),
    cause => ({ kind: 'not-loaded', face: 'star-tree', why: String(cause) } as const));
}
