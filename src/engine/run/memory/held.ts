import { noteFault } from '../../../core/workers/spawn';
import { unhandled } from '../../../core/result';
import type { Cost } from './shelf';

export type ShelfFault = { kind: 'absent' } | { kind: 'full'; name: string } | { kind: 'denied' | 'blocked' | 'unreadable' | 'unwritable' | 'unsized' | 'uncopied'; cause: unknown };

export function saysOfShelf(fault: ShelfFault): string {
  switch (fault.kind) {
    case 'absent': return 'This browser has no store for finished work. It will be made again at the next visit.';
    case 'denied': return 'This browser cannot keep finished work for another visit';
    case 'blocked': return 'The store of finished work is held by another page. Work will be made again.';
    case 'unreadable': return 'Saved work cannot be read. It will be made again.';
    case 'unwritable': return 'Finished work cannot be kept for another visit';
    case 'full': return 'Storage is full. Clearing older work and trying again.';
    case 'unsized': return 'This result cannot be sized for disk. It will be made again.';
    case 'uncopied': return 'The finished work could not be copied for another visit';
    default: return unhandled(fault);
  }
}

const detailOf = (fault: ShelfFault) => 'cause' in fault ? String(fault.cause) : 'name' in fault ? fault.name : '';
export const noteShelf = (fault: ShelfFault) => { noteFault(saysOfShelf(fault), detailOf(fault)); };

export interface WorkShelf {
  through(name: string, make: () => Promise<object>, cost?: (made: object) => Cost): Promise<object>;
  take(name: string): Promise<object | undefined>;
  give(name: string, made: object, cost?: Cost): void;
}
export interface PageShelf extends WorkShelf { share(port: MessagePort, lost: (why: string) => void): void }

let shelf: PageShelf | undefined;
export const browserShelf = () => shelf;
export function keepWork(store: PageShelf | undefined): void { shelf = store; }
