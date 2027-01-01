import { profileMs } from '../../../core/tape/profile';
import { isMobile } from '../../../core/runtime/browser';
import { handsOf, workerCrew, type CrewOwner, type CrewPort } from './crew';
import { Jobs } from './queue';
import { KEPT_MS, Memory, memoryBytes } from '../memory/usage';
import { connectChip } from './chip';
import { hearPage, shelfAt, type WorkPort, type WorkState } from '../memory/port';
import { browserShelf } from '../memory/shelf';
import { overOffered } from '../memory/offered';
export { browserShelf as workShelf, keepWork } from '../memory/shelf';

let make: () => CrewPort;
let owns: CrewOwner | undefined;
let replay: ReadonlyMap<string, number> | undefined, tellWorld: Jobs['tellWorld'];
export const hasWorkers = () => typeof make === 'function' && typeof Worker !== 'undefined';
export function supplyWorkers(factory: () => CrewPort, retained?: ReadonlyMap<string, number>, owner?: CrewOwner, tell?: Jobs['tellWorld']): void {
  make = factory;
  owns = owner;
  replay = retained;
  tellWorld = tell;
}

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
    if (current) current.shelf = overOffered(shared);
  }
}

export const makeWorkMemory = () => new Memory(memoryBytes(isMobile()), KEPT_MS, profileMs);

export function work(): Jobs {
  if (!current) {
    current = new Jobs(workerCrew(make, owns && handsOf(owns), undefined, replay), undefined, overOffered(shared ?? browserShelf()), makeWorkMemory());
    current.tellWorld = tellWorld;
    current.control(state);
  }
  return current;
}

export const existingWork = () => current;

export function stopWork(): void {
  current?.stop();
  current = undefined;
}

