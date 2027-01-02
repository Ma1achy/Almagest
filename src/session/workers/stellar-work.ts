import { attempt, succeeded } from '../../core/result';
import { catalogueAt } from '../../search/distance/addressed';
import { galaxyPath } from '../../search/distance/known';
import { neighbours } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/lookup';
import type { Answer } from '../../universe/address/faces';
import { StarField } from '../../search/distance/field';
import { catalogueStar } from '../../search/distance/reading';
import type { PreparedStars } from '../../search/distance/stellar-index';
import type { StarNear, TreeStar } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import { joinedShares } from '../../makers/cosmos/galaxy/laws/region-shares';
import type { NearAsk, RootAsk, TreeAsk } from './catalogue-plan';

export function* stellarRootSteps({ question, draw, young }: RootAsk) {
  const path = galaxyPath(question);
  if (!path.ok) return path;
  const catalogue = catalogueAt(question.seed, question.how, path.value.now, question.moment);
  const field = catalogue.model(path.value.home, draw);
  if (!field.ok) return field;
  yield;
  const result = yield* field.value.rootSteps(young && joinedShares(young));
  if (!result.ok) return result;
  const { positions, rest, anchors } = result.value;
  return succeeded({ rest, anchors, positions: { ...positions, atPc: positions.atPc.slice() } });
}

export function* starsNearSteps({ question, ask: { points, withinPc, most }, draw, young }: NearAsk): Generator<void, Answer<(readonly StarNear[])[]>> {
  const path = galaxyPath(question);
  if (!path.ok) return path;
  const field = catalogueAt(question.seed, question.how, path.value.now, question.moment).model(path.value.home, draw);
  if (!field.ok) return field;
  yield;
  const tree = yield* field.value.branchSteps(joinedShares(young));
  if (!tree.ok) return tree;
  const { cells, clusters } = tree.value, out: (readonly StarNear[])[] = [];
  for (const at of points) {
    yield;
    out.push(neighbours(cells, clusters, at, withinPc, most, field.value.unitPc));
  }
  return succeeded(out);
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
