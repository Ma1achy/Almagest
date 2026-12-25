import { expect, it } from 'vitest';
import { dead } from './dead';

it('has nothing on its pages that says it does something and does nothing', () => {
  expect(dead(['barred', 'system:3'])).toEqual([]); expect(dead(['barred'], [234, 506], 'touch')).toEqual([]);
}, 300000);
