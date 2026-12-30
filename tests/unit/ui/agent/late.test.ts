import { expect, it } from 'vitest';
import { pageCosts } from '../../../../src/ui/agent/subjects/late.dev';
import { QuestionLog } from '../../../../src/ui/agent/subjects/question-log.dev';

it('attributes a planted 17 ms page call to its question and keeps elapsed time separate', () => {
  const times = [20, 21, 38, 48, 50, 51, 53, 95];
  const log = new QuestionLog(0, 0, () => times.shift()!);
  const address = '10/273/448/247/0>8/12/3/0/17>A1';
  const blocked = log.start('surface', ['surface', address]);
  blocked.start('surface', address);
  blocked.end();
  blocked.finish('"°"', 'answered');

  const slow = log.start('facts', ['facts', address]);
  slow.start('pixel-inspection', address);
  slow.end();
  slow.finish('null', 'failed');

  const { questions, pending } = log.readings();
  expect(pending).toBe(0);
  const cost = pageCosts(questions, [], []);
  expect(cost.blocks).toEqual([{ kind: 'question call', maker: 'surface', address, startMs: 21, durationMs: 17,
    asked: `surface ${address}`, next: `surface ${address}` }]);
  expect(cost.slowest.map(row => [row.command, row.elapsedMs, row.answerBytes, row.state])).toEqual([
    ['facts', 45, 4, 'failed'], ['surface', 28, 4, 'answered'],
  ]);
});
