import { expect, it } from 'vitest';
import { sayLost } from '../../../../src/engine/render/picture/work-bounds';
import { until } from '../../../../src/session/agent-tools/until.dev';
import type { VerbAsk } from '../../../../src/session/plug/contract';
import { valueOf } from '../../names/value';

const cutAt = (x: number) => sayLost({ entries: 0, points: 0, cutRays: 1, cutAt: { x, y: 9 }, fullRays: 0 });
async function waited(failures: readonly string[], eachTurns = 2) {
  let turn = 0;
  const sweep = () => Math.min(failures.length - 1, Math.floor(turn / eachTurns)), live = {
    numbers: () => ({ late: Number(sweep() < failures.length - 1), lightSweepsSent: sweep() }), failure: () => failures[sweep()]!, ms: () => turn, turn: async () => { turn++; } };
  return { told: valueOf(await until({ args: ['late=0'], flags: { within: '5' }, live } as unknown as VerbAsk)) as { holds: boolean; summary: string; raysCut?: object }, sweeps: sweep() };
}

it('goes on where a few rays were cut here and there, and names them', async () => {
  const { told, sweeps } = await waited([cutAt(1), '', cutAt(2), cutAt(3), '']);
  expect(told).toMatchObject({ holds: true, raysCut: { most: 1, sweepsInTurn: 0 } });
  expect(sweeps).toBe(4);
});

it('ends where one pixel is cut sweep after sweep, and at once for any other failure', async () => {
  const stuck = await waited([cutAt(1), cutAt(5), cutAt(5), cutAt(5), cutAt(5), '']);
  expect(stuck.told).toMatchObject({ holds: false, raysCut: { pixel: '5 9', sweepsInTurn: 3 } });
  expect(stuck.sweeps).toBe(3);
  const lost = await waited([cutAt(1), 'The chip is gone', '']);
  expect(lost.told.summary).toContain('The chip is gone');
  expect(lost.sweeps).toBe(1);
});
