import { expect, it } from 'vitest';
import { saysWork, tasksOf, workOfPage } from '../../../../../src/app/measure/gate/page-tasks.dev';

const task = (startTime: number, duration: number) => ({ entryType: 'longtask', startTime, duration });
const frame = (startTime: number, duration: number, sourceFunctionName: string) => ({ entryType: 'long-animation-frame', startTime, duration, scripts: [{ duration: 1, invoker: 'other' }, { duration: duration - 5, sourceFunctionName, sourceURL: 'http://a/src/render.gpu.ts?t=1' }] });

it('names the longest task of the page since the place was asked for, by the script that ran in it', () => {
  const tasks = tasksOf([task(10, 900), task(1100, 60), task(2000, 282), frame(1990, 300, 'takeAnswer')], 1000);
  expect(tasks).toEqual([{ atMs: 1000, ms: 282, who: 'takeAnswer in render.gpu.ts' }, { atMs: 100, ms: 60 }]);
  const work = workOfPage(true, tasks, [{ atMs: 5, pageMs: 3, receiveMs: 0 }, { atMs: 20, pageMs: 7, receiveMs: 40 }]);
  expect(work).toMatchObject({ long: 2, longMs: 342, frames: 2, framesOver: 1, longestStage: { ms: 40, of: 'taking an answer' } });
  expect(saysWork(work)).toBe('longest task of the page 282 ms, takeAnswer in render.gpu.ts, after 1000 ms; 2 over 50 ms, 342 ms together, whether at work or waiting for a core is not told; 1 of 2 frames had a stage of the page over 8 ms, the longest taking an answer, 40 ms');
});
it('says when the browser tells no tasks, and never that there were none', () => {
  expect(saysWork(workOfPage(false, [], []))).toMatch(/not told by this browser/);
  expect(saysWork(workOfPage(true, [], []))).toMatch(/under 50 ms/);
});
