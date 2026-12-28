import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { listAllSpaceBases } from '../../../../../src/makers/built/space-works/design/bases';

it('keeps every design id in the same source group and order', () => {
  const ids = listAllSpaceBases().map(base => [base.sourceGroup, base.id]);
  expect(ids).toHaveLength(186);
  expect(createHash('sha256').update(JSON.stringify(ids)).digest('hex')).toBe('d779ccb77cfb5b5b9bcb87d6ddfebb610c162f40f27690056ecba11bff1ad6a1');
});
