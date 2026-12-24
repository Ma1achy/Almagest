import { expect, it } from 'vitest';
import { atOnce, breath, inSlices } from '../../src/photometric/slices';
function* count(n: number, ms: number): Generator<void, number> { let k = 0; for (let i = 0; i < n; i++) { yield; for (const t = performance.now(); performance.now() - t < ms;); k += i; } return k; }
it('gives the same result as in one go, and lets others in between', async () => {
  let others = 0, on = true; void (async () => { while (on) { await breath(); others++; } })();
  expect(await inSlices(count(60, 1))).toBe(atOnce(count(60, 0))); on = false; expect(others).toBeGreaterThan(3);
});
it('hands on what the work throws', async () => { await expect(inSlices((function* () { yield; throw Error('no gas'); })())).rejects.toThrow('no gas'); });
