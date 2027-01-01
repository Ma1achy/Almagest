import { noteFault } from '../../core/workers/spawn';
import { ARMS } from '../../makers/cosmos/galaxy/physics/gas/flow/arms/response';

// source: OURS, the page cannot stand still for a file as a worker does, so it has the one that the laws of a galaxy read before any face is opened
export async function armsSoon(): Promise<void> {
  const arms = await ARMS.soon();
  if (!arms.ok) noteFault('The gas of spiral arms could not be read', arms.error.message);
}
