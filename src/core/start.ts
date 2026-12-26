const stages = new Set<string>();

export function mark(what: string, startTime?: number) {
  if (stages.has(what)) return;
  stages.add(what);
  try { performance.mark('engine: ' + what, { startTime }); } catch {}
}

export function startTimes() {
  return Object.fromEntries((performance.getEntriesByType?.('mark') ?? [])
    .filter(m => m.name.startsWith('engine: ')).reverse().map(m => [m.name.slice(8), Math.round(m.startTime)]));
}
