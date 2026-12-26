import { startTimes } from '../core/start';
import { shaders } from '../engine/gpu/pipelines';

export function startReport() {
  const entries = (type: string) => (performance.getEntriesByType?.(type) ?? []) as PerformanceResourceTiming[];
  const files = [...entries('navigation'), ...entries('resource').filter(e => /\/(assets|aces)\/[^/?#]+\.(js|css|bin)([?#]|$)/.test(e.name))].map(e => ({
    file: e.entryType === 'navigation' ? 'page' : e.name.split(/[?#]/)[0]!.split('/').pop()!,
    by: e.initiatorType, startMs: Math.round(e.startTime), endMs: Math.round(e.responseEnd),
    transferred: e.transferSize, bytes: e.decodedBodySize,
  }));
  return { stagesMs: startTimes(), files, shaders: { asked: shaders.asked, made: shaders.made } };
}
