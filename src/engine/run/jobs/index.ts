import { profileMs } from '../../../core/tape/profile';
import { isMobile } from '../../../core/runtime/browser';
import { workerCrew, type CrewPort } from './crew';
import { Jobs } from './queue';
import { Memory, memoryBytes } from '../memory/usage';
import { hearPage, shelfAt, type WorkPort, type WorkState } from '../memory/port';
import { browserShelf } from '../memory/shelf';
export { browserShelf as workShelf, keepWork } from '../memory/shelf';

let make: () => CrewPort;
export const hasWorkers = () => typeof make === 'function' && typeof Worker !== 'undefined';
export function supplyWorkers(factory: () => CrewPort): void { make = factory; }

let current: Jobs | undefined;
let shared: ReturnType<typeof shelfAt> | undefined;
let state: WorkState = 'visible';
export function controlWork(change: WorkState) {
  if (change !== 'pressure') state = change;
  current?.control(change);
}
export function connectWork({ workState, statePort, savedPort }: WorkPort) {
  if (workState) controlWork(workState);
  if (statePort) hearPage(statePort, controlWork, why => { shared?.lose(why); });
  if (savedPort) {
    shared = shelfAt(savedPort);
    if (current) current.shelf = shared;
  }
}

// source: keep a minute of a visit in memory, subject to the byte limit
export const makeWorkMemory = () => new Memory(memoryBytes(isMobile()), 60_000, profileMs);

export function work(): Jobs {
  if (!current) {
    current = new Jobs(workerCrew(make), undefined, shared ?? browserShelf(), makeWorkMemory());
    current.control(state);
  }
  return current;
}

export const existingWork = () => current;

export function stopWork(): void {
  current?.stop();
  current = undefined;
}
