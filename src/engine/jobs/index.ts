import { isMobile } from '../../core/browser';
import { workerCrew } from '../crew';
import { Jobs } from '../jobs';
import { Memory, memoryBytes } from '../memory/usage';
import type { Shelf } from '../memory/shelf';

let make: () => Worker;
export const hasWorkers = () => typeof make === 'function' && typeof Worker !== 'undefined';
export function supplyWorkers(factory: () => Worker): void { make = factory; }

let current: Jobs | undefined;
let shelf: Shelf | undefined;
export const workShelf = () => shelf;
export function keepWork(store: Shelf | undefined): void { shelf = store; }

// source: keep a minute of a visit in memory, subject to the byte limit
export function work(): Jobs {
  return current ??= new Jobs(workerCrew(make),
    undefined, shelf, new Memory(memoryBytes(isMobile()), 60_000, () => performance.now()));
}

export const existingWork = () => current;

export function stopWork(): void {
  current?.stop();
  current = undefined;
}
