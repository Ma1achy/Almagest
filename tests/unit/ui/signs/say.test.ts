import { expect, it } from 'vitest';
import { said as pageSaid } from '../../../../src/app/views/page.dev';
import { length, said } from '../../../../src/ui/signs/say';

it('shares one distance and unit formatter between ui/signs/say and app/views/page.dev', () => {
  expect(pageSaid).toBe(said);
  expect([said(1234567, 'm'), said(0.25, 'm'), said(1.495978707e11, 'm'), said(3.4e21, 'm'), said(2048, 'bytes')]).toEqual([
    '1,230 km',
    '250 mm',
    '1 AU',
    '110 kpc',
    '2.05 kB',
  ]);
  expect(length(149597870700)).toBe('1 AU');
});
