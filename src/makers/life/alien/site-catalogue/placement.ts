import { noteFault } from '../../../../core/workers/spawn';
import { unhandled } from '../../../../core/result';
import { requestScene, type AlienView } from './index';
import type { ViewFault } from '../planetary-habitats/views';

function reason(error: ViewFault) {
  switch (error.kind) {
    case 'place': return `No place '${error.name}'`;
    case 'world': return `No world '${error.name}'`;
    case 'camera': return `No camera '${error.camera}' at ${error.place}`;
    case 'subject': return `No '${error.subject}' at ${error.place}`;
    default: return unhandled(error);
  }
}

export function placedScene(view: AlienView) {
  const result = requestScene(view);
  if (result.ok) return result.value;
  noteFault(`${reason(result.error)}. Leaving out this view.`);
  return null;
}
