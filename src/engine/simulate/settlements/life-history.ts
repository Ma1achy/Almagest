import { failed, type Result } from '../../../core/result';
import type { Life, PeopleLifeHistory } from '../../../makers/life/biospheres/gives';
import type { Minerals, MineralReserves } from '../../../makers/land/minerals/gives';
import type { Answer, AnswerFault } from '../../../universe/address/faces';

export type { PeopleLifeHistory } from '../../../makers/life/biospheres/gives';

export interface LifeWithHistory extends Life {
  history(): Promise<Answer<PeopleLifeHistory>>;
}

export interface MineralsWithReserves extends Minerals {
  reserves(): Answer<MineralReserves>;
}

export async function lifeHistory(life: Life): Promise<Result<PeopleLifeHistory, AnswerFault>> {
  return life.history?.() ?? failed({ kind: 'part-not-in-yet', what: 'dated complex life and world fuel reserves' });
}

export function mineralReserves(minerals: Minerals): Result<MineralReserves, AnswerFault> {
  return minerals.reserves?.() ?? failed({ kind: 'part-not-in-yet', what: 'world land, soil and mineral reserves for peoples' });
}
