import { existsSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { coverage, deal } from './parts.mjs';
import { measured } from './measure.mjs';
import seconds from './seconds.json';

it('assigns measured time to every case file when a test is split', () => {
  const files = readdirSync('tests/unit', { recursive: true }).map(path => 'tests/unit/' + path.replaceAll('\\', '/'));
  const parts = files.filter(path => path.includes('/parts/') && /\.test\.(ts|mjs)$/.test(path));
  const missing = parts.filter(path => !Object.hasOwn(seconds, path));
  expect(missing, 'Divide the original seconds among the parts by full case count in seconds.json').toEqual([]);
});

it('deals the heaviest first, using the median for a new file, independent of discovery order', () => {
  const files = ['new', 'short', 'long', 'other', 'last'];
  const seconds = { short: 1, long: 12, other: 9, last: 3 };
  const parts = deal(files, seconds, 2);
  expect(parts).toEqual([{ files: ['long', 'last', 'short'], seconds: 16 }, { files: ['other', 'new'], seconds: 15 }]);
  expect(deal(files.reverse(), seconds, 2)).toEqual(parts);
});

it('gives every file to exactly one of the sixteen runners and reports a missing and doubled file together', () => {
  const files = Array.from({ length: 63 }, (_, i) => `suite/${i}.test.ts`);
  const parts = deal(files, { [files[0]]: 4 }, 16);
  expect(parts).toHaveLength(16);
  expect(parts.flatMap(p => p.files).sort()).toEqual([...files].sort());
  const doubled = parts[0].files[0];
  const [missing] = parts[1].files.splice(0, 1, doubled);
  expect(coverage(files, parts)).toEqual({ ok: false, error: { kind: 'coverage', missing: [missing], extra: [doubled] } });
});

it('keeps repository paths and elapsed seconds from completed Vitest files', () => {
  const file = { name: '/runner/project/tests/unit/first.test.ts', startTime: 3100, endTime: 5350, status: 'passed' };
  expect(measured([file, { ...file, name: 'tools/second.test.mjs' }])).toEqual({
    ok: true, value: { 'tests/unit/first.test.ts': 2.25, 'tools/second.test.mjs': 2.25 },
  });
  expect(measured([{ ...file, status: 'failed' }]).ok).toBe(false);
  expect(measured([file, file]).ok).toBe(false);
  const missing = Object.keys(seconds).filter(path => !existsSync(path));
  expect(missing, 'Update the paths in seconds.json when moving measured tests').toEqual([]);
});
