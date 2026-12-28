import { noteFault } from '../workers/spawn';
import { attempt } from '../result';
const stages = new Set<string>();

export function mark(what: string, startTime?: number) {
  if (stages.has(what)) return;
  const recorded = attempt(() => performance.mark('engine: ' + what, { startTime }),
    cause => ({ kind: 'mark', cause } as const));
  if (recorded.ok) stages.add(what);
  else noteFault('Could not record the start of ' + what, String(recorded.error.cause));
}

export function startTimes() {
  return Object.fromEntries((performance.getEntriesByType?.('mark') ?? [])
    .filter(m => m.name.startsWith('engine: ')).reverse().map(m => [m.name.slice(8), Math.round(m.startTime)]));
}
