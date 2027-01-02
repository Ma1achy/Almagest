import { expect, it, vi } from 'vitest';
import { fetchTimes } from '../../../../src/core/tape/fetched.dev';
import { mark, startTimes } from '../../../../src/core/tape/start';

it('keeps the first time of a stage', () => {
  mark('tested stage', 10);
  mark('tested stage', 20);
  expect(startTimes()['tested stage']).toBe(10);
});

it('tells when the document and the workers of the page were asked for and there, and leaves out its other files', () => {
  const entry = (name: string, startTime: number) => ({ name, startTime, responseStart: startTime + 5, responseEnd: startTime + 9, decodedBodySize: 7 });
  vi.spyOn(performance, 'getEntriesByType').mockImplementation(type => (type === 'navigation' ? [entry('https://a.org/?seed=1', 0)] : [entry('https://a.org/assets/crew.worker-B1.js', 40), entry('https://a.org/assets/height-C2.js', 50)]) as never);
  expect(fetchTimes().map(({ file, askedMs, thereMs }) => [file, askedMs, thereMs])).toEqual([['the document', 0, 9], ['crew.worker-B1.js', 40, 49]]);
  vi.restoreAllMocks();
});
