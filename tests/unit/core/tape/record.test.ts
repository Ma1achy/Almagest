import { expect, it } from 'vitest';
import { record } from '../../../../src/core/tape/record.dev';
import { tape } from '../../../../src/core/tape/writer';

it('hands callers only a frozen writer and restores it after a nested recording', () => {
  const outer = record(() => {
    const writer = tape;
    expect(writer).toBeDefined();
    expect(Object.isFrozen(writer)).toBe(true);
    expect(writer).not.toHaveProperty('steps');
    writer?.step('before', null, 1);
    const inner = record(() => tape?.draw('test.stream', 'a', 3));
    expect(inner.made).toBe(3);
    expect(inner.steps[0]!.draws['test.stream']!.count).toBe(1);
    expect(tape).toBe(writer);
    tape?.step('after', null, 2);
  });
  expect(tape).toBeUndefined();
  expect(outer.steps.map(step => step.name)).toEqual(['before', 'after', 'made']);
});
