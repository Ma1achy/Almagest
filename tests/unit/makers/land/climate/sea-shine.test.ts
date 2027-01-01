import { expect, it } from 'vitest';
import { packed } from '../../../../../src/makers/land/climate/solve/sea-shine.json';
import { makeInterfaceTable } from '../../../../../src/makers/land/climate/solve/sea-shine';

it('keeps the shine of the sea as its law gives it', () => {
  expect(packed).toBe(Buffer.from(makeInterfaceTable().buffer).toString('base64'));
});
