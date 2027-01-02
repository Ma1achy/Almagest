import { succeeded } from '../../../../../src/core/result';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import type { PastAsked, SpaceAt } from '../../../../../src/makers/cosmos/interiors/past/record';
import { elapsedGyr } from '../../../../../src/universe/time/now';

export const spaceAtOf = ({ system, body }: PastAsked): SpaceAt => async moment => {
  const then = { ...system, spec: { ...system.spec, age: system.spec.age + elapsedGyr(moment) } };
  const found = solveBodyEnvironment(then, body.id, moment);
  if (!found.ok || found.value.kind !== 'world') return succeeded(null);
  const { inside, field, bubble, loss } = found.value;
  return succeeded({
    radiusM: inside.shape.meanRadiusM, xuvLossKgS: loss.xuvLossKgS, windLossKgS: loss.windSputteringKgS + loss.polarOutflowKgS,
    fieldT: field.surfaceEquatorialDipoleT, shield: bubble.shieldKind,
  });
};
