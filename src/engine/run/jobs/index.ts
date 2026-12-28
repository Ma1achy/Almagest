import { profileMs } from '../../../core/tape/profile';
import { isMobile } from '../../../core/runtime/browser';
import { workerCrew, type CrewPort } from './crew';
import { Jobs } from './queue';
import { Memory, memoryBytes } from '../memory/usage';
import { browserShelf } from '../memory/shelf';
export { browserShelf as workShelf, keepWork } from '../memory/shelf';

let make: () => CrewPort;
export const hasWorkers = () => typeof make === 'function' && typeof Worker !== 'undefined';
export function supplyWorkers(factory: () => CrewPort): void { make = factory; }

let current: Jobs | undefined;

// source: keep a minute of a visit in memory, subject to the byte limit
export function work(): Jobs {
  return current ??= new Jobs(workerCrew(make),
    undefined, browserShelf(), new Memory(memoryBytes(isMobile()), 60_000, profileMs));
}

export const existingWork = () => current;

export function stopWork(): void {
  current?.stop();
  current = undefined;
}
