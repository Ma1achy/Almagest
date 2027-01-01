export interface PageTask { readonly atMs: number; readonly ms: number; readonly who?: string }
export interface PageStage { readonly atMs: number; readonly pageMs: number; readonly receiveMs: number }
interface Script { readonly duration: number; readonly invoker?: string; readonly sourceURL?: string; readonly sourceFunctionName?: string }
export interface Entry { readonly startTime: number; readonly duration: number; readonly entryType: string; readonly scripts?: readonly Script[] }

// source: OURS, half of a frame at sixty a second, the rest is for the browser; asked for by the owner's wish that nothing hitches
export const MOST_TASK_MS = 8;
// source: W3C Long Tasks and Long Animation Frames, both tell of what is longer than this only
const TOLD_MS = 50;

const nameOf = ({ sourceFunctionName, invoker, sourceURL }: Script) => [sourceFunctionName || invoker || 'unnamed', sourceURL?.split('/').at(-1)?.split('?')[0]].filter(Boolean).join(' in ');

export function tasksOf(entries: readonly Entry[], fromMs: number): PageTask[] {
  const frames = entries.filter(({ entryType, scripts }) => entryType === 'long-animation-frame' && scripts?.length);
  return entries.filter(({ entryType, startTime }) => entryType === 'longtask' && startTime >= fromMs).map(({ startTime, duration }) => {
    const within = frames.find(one => one.startTime < startTime + duration && startTime < one.startTime + one.duration), script = [...within?.scripts ?? []].sort((a, b) => b.duration - a.duration)[0];
    return { atMs: startTime - fromMs, ms: duration, ...script && { who: nameOf(script) } };
  }).sort((a, b) => b.ms - a.ms);
}

export interface PageWork { readonly told: boolean; readonly longest?: PageTask; readonly long: number; readonly longMs: number; readonly frames: number; readonly framesOver: number; readonly longestStage?: { readonly atMs: number; readonly ms: number; readonly of: 'drawing' | 'taking an answer' } }
export function workOfPage(told: boolean, tasks: readonly PageTask[], stages: readonly PageStage[]): PageWork {
  const dear = stages.flatMap(({ atMs, pageMs, receiveMs }) => [{ atMs, ms: pageMs, of: 'drawing' as const }, { atMs, ms: receiveMs, of: 'taking an answer' as const }]).sort((a, b) => b.ms - a.ms)[0];
  return { told, long: tasks.length, longMs: tasks.reduce((sum, { ms }) => sum + ms, 0), frames: stages.length, framesOver: stages.filter(({ pageMs, receiveMs }) => Math.max(pageMs, receiveMs) > MOST_TASK_MS).length, ...tasks[0] && { longest: tasks[0] }, ...dear && dear.ms > 0 && { longestStage: dear } };
}

export function saysWork({ told, longest, long, longMs, frames, framesOver, longestStage }: PageWork): string {
  const stage = longestStage ? `${framesOver} of ${frames} frames had a stage of the page over ${MOST_TASK_MS} ms, the longest ${longestStage.of}, ${Math.round(longestStage.ms)} ms` : 'no stage of the page was timed';
  if (!told) return `longest task of the page is not told by this browser; ${stage}`;
  return `longest task of the page ${longest ? `${Math.round(longest.ms)} ms, ${longest.who ?? 'by what is not told'}, after ${Math.round(longest.atMs)} ms; ${long} over ${TOLD_MS} ms, ${Math.round(longMs)} ms together, whether at work or waiting for a core is not told` : `under ${TOLD_MS} ms`}; ${stage}`;
}
