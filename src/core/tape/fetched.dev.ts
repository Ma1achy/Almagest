// source: OURS, the document and the scripts of workers, whose way to the page no mark of ours can stand in
export function fetchTimes() {
  const round = (ms: number) => Math.round(ms);
  const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')] as PerformanceResourceTiming[];
  return entries.filter(entry => /worker[^/]*\.js|\/index|main|\/$|\?/.test(entry.name))
    .map(({ name, startTime, responseStart, responseEnd, decodedBodySize }) => ({ file: name.split('/').at(-1)!.split('?')[0] || 'the document', askedMs: round(startTime), firstByteMs: round(responseStart), thereMs: round(responseEnd), bytes: decodedBodySize }));
}
