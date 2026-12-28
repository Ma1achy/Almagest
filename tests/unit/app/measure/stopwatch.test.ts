import { expect, it } from 'vitest';
import { STOPWATCH_SAYS, stopwatchPlaces } from '../../../../tools/checks/code/stopwatch.mjs';

const check = (text: string, file = 'tests/unit/nested/example.test.ts') => stopwatchPlaces(new Map([[file, text]]));
const race = 'await Promise.race([work(), new Promise((_, fail) => setTimeout(fail, 25))]);';

it.each([
  'const t = performance.now(); go(); expect(performance.now() - t).toBeLessThan(5);',
  'const a = Date.now(), b = go(), ms = Date.now() - a; expect(ms / n, name).toBeLessThanOrEqual(limit);',
  'const start = process.hrtime.bigint(); const ns = process.hrtime.bigint() - start; expect(10n).toBeGreaterThan(ns);',
  'const t = process.hrtime(); const [s, ns] = process.hrtime(t); assert.ok(s * 1e9 + ns < budget);',
  'const start = process.cpuUsage(); const used = process.cpuUsage(start); expect(used.user + used.system).toBeLessThan(2000);',
  'const now = () => globalThis.performance.now(); const t = now(); expect(now() - t < 2).toBe(true);',
  'const times = []; for (;;) { const t = performance.now(); times.push(performance.now() - t); } times.sort(); expect(times[5]!).toBeLessThan(1);',
  'let worst = 0; const t = Date.now(); worst = Math.max(worst, Date.now() - t); expect(worst).not.toBeGreaterThan(5);',
  'const start = new Date().getTime(); if (Date.now() - start > 5) throw Error("slow");',
  'const limit = Date.now() + 5; expect(Date.now()).toBeLessThan(limit);',
  'const { now: time } = Date; const start = time(); expect(time() - start).toBe(0);',
  'function stamp() { return performance.now(); } const start = stamp(); expect(stamp() - start).toBeLessThan(10);',
  'const t = Date.now(); const fast = Date.now() - t < 5; expect(fast).toBe(true);',
  'const timeout = new Promise((_, reject) => setTimeout(reject, 25)); await Promise.race([work(), timeout]);',
  'const cost = () => { const t = Date.now(); work(); const ms = Date.now() - t; return ms; }; expect(cost()).toBeLessThan(2);',
  'const times = Array.from({length: 11}, () => { const t = performance.now(); run(); return performance.now() - t; }); expect(times.sort()[5]).toBeLessThan(2);',
  'const times = new Map(); const t = performance.now(); times.set("reply", performance.now() - t); expect(times.get("reply")).toBeLessThan(1);',
  'vi.useFakeTimers(); vi.useRealTimers(); const t = Date.now(); expect(Date.now() - t).toBeLessThan(1);',
  race,
])('counts work instead of accepting %s', source => {
  const found = check('\n' + source);
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({ line: 2, rule: 'stopwatch' });
  expect(STOPWATCH_SAYS.stopwatch).toMatch(/count work/i);
});

it('checks JavaScript unit files and leaves benchmarks alone', () => {
  const source = 'expect(performance.now() - start).toBeLessThan(5);';
  expect(check(source, 'tests/unit/a.test.mjs')).toHaveLength(1);
  for (const file of ['tests/perf/a.test.ts', 'tools/perf/a.mjs', 'src/ui/a.ts']) expect(check(source, file)).toEqual([]);
});

it.each([
  'it("wait", async () => { vi.useFakeTimers(); const t = Date.now(); await vi.advanceTimersByTimeAsync(2); expect(Date.now() - t).toBeGreaterThan(1); });',
  'beforeEach(() => vi.useFakeTimers()); it("schedule", () => { const t = performance.now(); vi.advanceTimersByTime(3); expect(performance.now() - t).toBeGreaterThan(2); });',
  'const t = performance.now(); work(); console.log(performance.now() - t); expect(count).toBeLessThan(5);',
  'it("whole", () => expect(work()).toBe(true), 10000);',
  'const t = performance.now(); expect(performance.now()).toBeGreaterThan(t);',
  'const t = clock.now(); expect(clock.now() - t).toBeLessThan(2);',
  'const text = "expect(Date.now() - start).toBeLessThan(5)";',
  'it("a", () => { const t = performance.now(); }); it("b", () => { const t = cells(); expect(t).toBeLessThan(5); });',
])('allows %s', source => { expect(check(source)).toEqual([]); });
