import { noteFault } from '../../../../core/workers/spawn';
import { unhandled } from '../../../../core/result';
import { animalAt } from './kind';
import type { AnimalFault } from '../../../../makers/life/fauna/request';

function reason(error: AnimalFault) {
  switch (error.kind) {
    case 'air-kind': return `No kind '${error.design}' of the air`;
    case 'part': return `No part '${error.part}' in '${error.design}'`;
    case 'size': return `No size for '${error.key}'`;
    case 'design': return `No design '${error.id}'`;
    case 'pose': return `No pose '${error.pose}' for '${error.id}'`;
    case 'movement': return `No movement for '${error.id}'`;
    default: return unhandled(error);
  }
}

export function placedAnimal(...request: Parameters<typeof animalAt>) {
  const animal = animalAt(...request);
  if (animal.ok) return [animal.value];
  noteFault(`${reason(animal.error)}. Leaving it out.`);
  return [];
}
