import { expect, it } from 'vitest';
import { atOnce, breath, inSlices } from '../../../../../src/makers/cosmos/galaxy/slices';
function* count(n: number, ms: number): Generator<void, number> { let k = 0; for (let i = 0; i < n; i++) { yield; for (const t = performance.now(); performance.now() - t < ms;); k += i; } return k; }
it('gives the same result as in one go, and lets others in between', async () => {
  let others = 0, on = true; void (async () => { while (on) { await breath(); others++; } })();
  expect(await inSlices(count(60, 1))).toBe(atOnce(count(60, 0))); on = false; expect(others).toBeGreaterThan(3);
});
it('hands on what the work throws', async () => { await expect(inSlices((function* () { yield; throw Error('no gas'); })())).rejects.toThrow('no gas'); });

it('stirs the gas in slices, to the same tile and flow as at once', async () => {
  const { stirFlow, stirTile } = await import('../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/stir'), { STIR_STRETCH, stirNow, stirReady } = await import('../../../../../src/engine/render/volume/tree/stir');
  let turns = 0; const clock = setInterval(() => turns++, 0);
  const made = await stirReady(); clearInterval(clock);
  const { stirring } = await import('../../../../../src/engine/render/volume/tree/stir');
  expect(Buffer.from(stirring.jobs.tile.run().texels.buffer).equals(Buffer.from(made.texels.buffer))).toBe(true);
  expect(turns).toBeGreaterThan(5);
  const tile = stirTile(STIR_STRETCH);
  expect(made.tile).toEqual(tile);
  expect(stirNow()).toBe(made.tile);
  expect(made.texels.length).toBe(4 * 65 ** 3 * 2);
  expect(stirFlow(tile).length).toBe(3 * 64 ** 3);
});
