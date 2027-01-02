import { profileMs } from '../../../core/tape/profile';
import { isMobile } from '../../../core/runtime/browser';
import { workerCrew } from './crew';
import { Jobs } from './queue';
import { KEPT_MS, Memory, memoryBytes } from '../memory/usage';
import { connectChip } from './chip';
import { hearPage, shelfAt, type WorkPort, type WorkState } from '../memory/port';
import { browserShelf } from '../memory/shelf';
import { workerSupply } from './supply';
export { browserShelf as workShelf, keepWork } from '../memory/shelf';
export { hasWorkers, supplyWorkers } from './supply';

let current: Jobs | undefined;
let shared: ReturnType<typeof shelfAt> | undefined;
let state: WorkState = 'visible';
export function controlWork(change: WorkState) {
  if (change !== 'pressure') state = change;
  current?.control(change);
}
export function connectWork({ workState, statePort, savedPort, chipPort }: WorkPort) {
  connectChip(chipPort);
  if (workState) controlWork(workState);
  if (statePort) hearPage(statePort, controlWork, why => { shared?.lose(why); });
  if (savedPort) {
    shared = shelfAt(savedPort);
    if (current) current.shelf = shared;
  }
}

export const makeWorkMemory = () => new Memory(memoryBytes(isMobile()), KEPT_MS, profileMs);

export function work(): Jobs {
  if (!current) {
    current = new Jobs(workerCrew(workerSupply.make, undefined, undefined, workerSupply.replay), undefined, shared ?? browserShelf(), makeWorkMemory());
    current.control(state);
  }
  return current;
}

export const existingWork = () => current;

export function stopWork(): void {
  current?.stop();
  current = undefined;
}

