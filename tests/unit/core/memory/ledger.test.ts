import { expect, it } from 'vitest';
import { Ledger } from '../../../../src/core/memory/ledger';

it('lets go of what was used longest ago, whoever keeps it, once all of it together is too much', () => {
  const ledger = new Ledger(100), woods = ledger.map<string, number>('woods', bytes => bytes), forms = ledger.map<string, number>('forms', bytes => bytes);
  woods.set('a', 40);
  forms.set('a', 40);
  expect(woods.get('a')).toBe(40);
  woods.set('b', 30);
  expect(forms.has('a')).toBe(false);
  expect(woods.has('a')).toBe(true);
  expect(ledger.byOwner()).toEqual({ woods: 70 });
  woods.set('b', 10);
  expect(ledger.bytes).toBe(50);
});

it('keeps the newest even when it is too much alone, for it is in use', () => {
  const ledger = new Ledger(100), woods = ledger.map<string, number>('woods', bytes => bytes);
  woods.set('small', 10);
  woods.set('large', 500);
  expect([woods.has('small'), woods.has('large')]).toEqual([false, true]);
  woods.set('next', 10);
  expect(ledger.byOwner()).toEqual({ woods: 10 });
});

it('counts no longer what its keeper gave back', () => {
  const ledger = new Ledger(100), woods = ledger.map<string, number>('woods', bytes => bytes);
  woods.set('a', 40);
  woods.delete('a');
  woods.delete('a');
  expect([woods.has('a'), ledger.bytes]).toEqual([false, 0]);
});
