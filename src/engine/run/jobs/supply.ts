import { broken } from '../../../core/result';
import type { CrewOwner, CrewPort } from './crew';
import type { Jobs } from './queue';

interface WorkerSupply { make(): CrewPort; replay?: ReadonlyMap<string, number>; owner?: CrewOwner; tellWorld?: Jobs['tellWorld']; offered?: () => Promise<Readonly<Record<string, object>>> }
let supply: WorkerSupply = {
  make() { return broken('Supply the workers before asking for a job'); },
};
let supplied = false;
export const workerSupply = () => supply;
export const hasWorkers = () => supplied && typeof Worker !== 'undefined';

export function supplyWorkers(make: () => CrewPort, replay?: ReadonlyMap<string, number>, owner?: CrewOwner, tellWorld?: Jobs['tellWorld'], offered?: WorkerSupply['offered']): void {
  supply = { make, replay, owner, tellWorld, offered };
  supplied = true;
}
