import { failed } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { WorldInfrastructure } from '../../../makers/built/networks/grow/world';
import type { OpenWorld, WorldHost } from '../level/open-world';
import { atBody, bodyFaceFault } from '../settlements/at-body';
import { LevelPassing, passing } from '../level/passing';
import type { Cell, WorldLevel } from '../level/world';
import { makeInfrastructureLevels } from './levels';

export async function openInfrastructure(host: WorldHost): Promise<OpenWorld> {
  const taken = await host.take('networks');
  if (!taken.ok) return bodyFaceFault(taken.error);
  const passes = new LevelPassing(() => host.wake());
  return atBody(host, taken.value, async (networks): Promise<Answer<WorldInfrastructure>> =>
    networks.infrastructure?.('ground') ?? failed({ kind: 'part-not-in-yet', what: 'dated infrastructure' }),
  (world, body) => ({ world, bodyFrame: body.own!, orbitFrame: body.system }),
  ['infrastructure/world'], contexts => passing(makeInfrastructureLevels(contexts).levels as Readonly<Record<string, WorldLevel<Cell>>>, passes));
}
