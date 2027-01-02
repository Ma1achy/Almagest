import { heldFile, type FileFault } from '../../../../core/loading/held-file';
import { BoundedMap } from '../../../../core/memory/cache';
import { succeeded, type Result } from '../../../../core/result';
import type { Flow, FlowName } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { readFlow } from '../core';

// source: tools/studies/birth/pack-flows.py, the gas of a disc about its planets, solved once and read by every disc that names it
const FILES: Readonly<Record<FlowName, ReturnType<typeof heldFile>>> = {
  trio: heldFile('disc-flow-trio', () => new URL('../flow/trio.flow', import.meta.url)),
  cavity: heldFile('disc-flow-cavity', () => new URL('../flow/cavity.flow', import.meta.url)),
  heavy: heldFile('disc-flow-heavy', () => new URL('../flow/heavy.flow', import.meta.url)),
  fed: heldFile('disc-flow-fed', () => new URL('../flow/fed.flow', import.meta.url)),
  giants: heldFile('disc-flow-giants', () => new URL('../flow/giants.flow', import.meta.url)),
  companion: heldFile('disc-flow-companion', () => new URL('../flow/companion.flow', import.meta.url)),
  vortex: heldFile('disc-flow-vortex', () => new URL('../flow/vortex.flow', import.meta.url)),
};
const read = new BoundedMap<FlowName, Flow>(Object.keys(FILES).length);
export async function solvedFlow(name: FlowName): Promise<Result<Flow, FileFault>> {
  const had = read.get(name);
  if (had) return succeeded(had);
  const ready = await FILES[name].soon();
  if (!ready.ok) return ready;
  const bytes = FILES[name].bytes();
  if (!bytes.ok) return bytes;
  const flow = readFlow(bytes.value);
  read.set(name, flow);
  return succeeded(flow);
}
