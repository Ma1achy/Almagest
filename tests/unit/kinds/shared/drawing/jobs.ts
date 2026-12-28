import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { freeTests, isSlow } from './free';

export function slowJobs(name: string): void {
  freeTests(WORLD_KINDS.filter(k => isSlow(k) && k.id === name), true);
}

function group(id: string) {
  if (id === 'space-ship' || id === 'space-station') return 'craft';
  if (id === 'hanging-rock') return 'hanging-rock';
  return 'other';
}

export function ordinaryJobs(part: ReturnType<typeof group>): void {
  freeTests(WORLD_KINDS.filter(k => group(k.id) === part), false);
}
