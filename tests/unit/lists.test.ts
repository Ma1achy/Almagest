import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { mergedCounts, mergedEntries, mergedGroups, settle, writeCounts, writeRules } from '../../tools/lists.mjs';

it('counts take what each side took off and put on', () => {
  expect(mergedCounts({ a: { x: 5, y: 1 } }, { a: { x: 3, y: 1 } }, { a: { x: 4 }, b: { x: 2 } })).toEqual({ a: { x: 2 }, b: { x: 2 } });
});
it('places keep how often they stand, and who holds them', () => {
  const at = (key: string, held?: string) => ({ key, ...held && { held } });
  const merged = mergedEntries([at('a'), at('a'), at('b')], [at('a'), at('b')], [at('a'), at('a', 'x'), at('c')], e => e.key);
  expect(merged.map(e => e.key)).toEqual(['a', 'c']);
});
it('designs that wait keep their reasons', () => {
  const group = (reason: string, ...items: string[]) => ({ reason, items });
  expect(mergedGroups([group('later', 'a', 'b')], [group('later', 'b')], [group('later', 'a', 'b'), group('soon', 'c')])).toEqual([group('later', 'b'), group('soon', 'c')]);
});

function twoBranches(first: string, second: string, third: string) {
  const root = mkdtempSync(join(tmpdir(), 'lists-')), path = join(root, 'tools/slop.json');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.com', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  const commit = (text: string) => { writeFileSync(path, text); git('add', '.'); git('commit', '-qm', 'x'); };
  mkdirSync(join(root, 'tools')); git('init', '-qb', 'one'); commit(first);
  git('checkout', '-qb', 'two'); commit(second); git('checkout', '-q', 'one'); commit(third);
  let clash = false;
  try { git('merge', 'two'); } catch (why) { clash = /CONFLICT/.test(String((why as { stdout?: string }).stdout)); if (!clash) throw why; }
  return { root, clash, read: () => JSON.parse(readFileSync(path, 'utf8')) as unknown };
}
it('two branches that change neighbours do not clash', () => {
  const { root, clash, read } = twoBranches(writeCounts({ a: { x: 5 }, b: { x: 5 } }), writeCounts({ a: { x: 4 }, b: { x: 5 } }), writeCounts({ a: { x: 5 }, b: { x: 4 } }));
  expect(clash).toBe(false); expect(read()).toEqual({ a: { x: 4 }, b: { x: 4 } });
  rmSync(root, { recursive: true });
});
it('two branches that change the same file are settled', () => {
  const { root, clash, read } = twoBranches(writeCounts({ a: { x: 5 } }), writeCounts({ a: { x: 4 } }), writeCounts({ a: { x: 3 } }));
  expect(clash).toBe(true);
  expect(settle(root)).toEqual({ settled: ['tools/slop.json'], left: [] });
  expect(read()).toEqual({ a: { x: 2 } });
  rmSync(root, { recursive: true });
});
it('what is written reads the same', () => {
  expect(JSON.parse(writeCounts({ b: { y: 1, x: 2 }, a: {} }))).toEqual({ a: {}, b: { x: 2, y: 1 } });
  expect(JSON.parse(writeRules([{ rule: 'clock', key: 'b' }, { rule: 'chance', key: 'a' }]))).toEqual([{ rule: 'chance', key: 'a' }, { rule: 'clock', key: 'b' }]);
});
