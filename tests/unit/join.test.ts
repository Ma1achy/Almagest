import { expect, it } from 'vitest';
import { addedBreaches, outside, readResults, redThenGreen } from '../../tools/checks/join.mjs';
import type { Listed } from '../../tools/checks/rules.mjs';

const report = (status: string, ...tests: [string, string][]) => readResults({ testResults: [{ status, assertionResults: tests.map(([fullName, status]) => ({ fullName, status })) }] });
const none = report('failed'), nothing = readResults(null);

it('a test that is red without the change and green with it holds it', () => {
  expect(redThenGreen(report('failed', ['a', 'failed'], ['b', 'passed']), report('passed', ['a', 'passed'], ['b', 'passed']))).toEqual({ ok: true, red: 1, always: ['b'] });
  expect(redThenGreen(none, report('passed', ['a', 'passed'])).ok).toBe(true);
  expect(redThenGreen(nothing, report('passed', ['a', 'passed'])).ok).toBe(true);
});
it('one that is green without it, red with it, or never runs, does not', () => {
  const green = report('passed', ['a', 'passed']);
  expect(redThenGreen(green, green)).toMatchObject({ ok: false });
  expect(redThenGreen(none, report('failed', ['a', 'failed']))).toEqual({ ok: false, why: 'red on the branch: a' });
  expect(redThenGreen(none, none).ok).toBe(false);
  expect(redThenGreen(none, nothing).ok).toBe(false);
  expect(redThenGreen(none, report('passed', ['a', 'skipped'])).ok).toBe(false);
});
it('names what lies outside the job', () => {
  expect(outside(['src/kinds/life/fern/a.ts', 'src/kinds/life/fern-tree/a.ts', 'tests/unit/a.test.ts', 'tools/checks/slop/slop.json', 'src/core/a.ts'], ['src/kinds/life/fern/', 'src/core/a.ts'])).toEqual(['src/kinds/life/fern-tree/a.ts']);
});
it('a breach put on the list is found, also a second of the same text; one of a rule that is new is not', () => {
  const a: Listed = { rule: 'clock', key: 'a' }, b: Listed = { rule: 'switch', key: 'b' };
  expect(addedBreaches([a], [a, a, b], new Set(['clock']))).toEqual([a]);
  expect(addedBreaches([a], [a], new Set(['clock', 'switch']))).toEqual([]);
});
