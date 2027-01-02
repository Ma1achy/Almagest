import { broken } from '../../../core/result';
import type { CrewPort } from './crew';

export const workerSupply: { make(): CrewPort; replay?: ReadonlyMap<string, number> } = {
  make() { return broken('Supply the workers before asking for a job'); },
};
let supplied = false;
export const hasWorkers = () => supplied && typeof Worker !== 'undefined';

export function supplyWorkers(make: () => CrewPort, replay?: ReadonlyMap<string, number>): void {
  workerSupply.make = make;
  workerSupply.replay = replay;
  supplied = true;
}
