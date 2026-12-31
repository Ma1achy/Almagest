import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { BareQuestions } from '../../../../../src/engine/render/frame/questions';

it('answers a later question while an earlier one still waits for its answer', async () => {
  const questions = new BareQuestions(() => {});
  const long = questions.ask({ of: 'galaxy-address', address: 'far' }), short = questions.ask({ of: 'late' });
  const first = questions.next!;
  questions.sent(first.id);
  const second = questions.next!;
  expect(second.ask).toEqual({ of: 'late' });
  questions.sent(second.id);
  expect(questions.next).toBeUndefined();
  questions.answer(second.id, 'late now');
  expect(await short).toEqual(succeeded('late now'));
  expect(questions.awaiting).toBe(true);
  questions.answer(first.id, 'found');
  expect(await long).toEqual(succeeded('found'));
  expect(questions.awaiting).toBe(false);
});
