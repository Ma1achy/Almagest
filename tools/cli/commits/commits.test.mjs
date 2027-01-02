import { expect, it } from 'vitest';
import { firstDifference, lateDifference } from './compare.mjs';
import { checkOf, halved } from './first-bad.mjs';

const line = Array.from({ length: 40 }, (_, i) => 'c' + i);
const between = async (bad, goods) => { const from = Math.max(...goods.map(one => line.indexOf(one))), to = line.indexOf(bad), left = line.slice(from + 1, to + 1), middle = left.length >> 1; return [...left].sort((a, b) => Math.abs(left.indexOf(a) - middle) - Math.abs(left.indexOf(b) - middle)); };
const broken = (at, skips = []) => async commit => skips.includes(commit) ? { is: 'skip', says: 'does not open' } : line.indexOf(commit) >= at ? { is: 'bad', says: "No job 'deposits' of 'stuffs'" } : { is: 'good', says: 'passes' };

it('finds the commit that broke a check in few visits, over commits that do not open', async () => {
  const plain = await halved({ good: 'c0', bad: 'c39', between, test: broken(23) });
  expect(plain).toMatchObject({ found: 'c23', says: "No job 'deposits' of 'stuffs'" });
  expect(plain.asked).toBeLessThan(10);
  expect(await halved({ good: 'c0', bad: 'c39', between, test: broken(23, ['c22', 'c20']) })).toMatchObject({ found: 'c23', orEarlier: ['c22'] });
});
it('says so when the ends do not hold the fault between them', async () => {
  expect(await halved({ good: 'c0', bad: 'c5', between, test: broken(23) })).toMatchObject({ found: null, why: expect.stringContaining('later commit passes') });
  expect(await halved({ good: 'c30', bad: 'c39', between, test: broken(23) })).toMatchObject({ found: null, why: expect.stringContaining('earlier commit fails') });
});
it('names the first step that differs and takes a number that moved for no difference', () => {
  const steps = (...rows) => rows.map(([step, is, says]) => ({ step, is, says }));
  const before = steps(['asked', 'holds', 'stands at 100 m'], ['drawn', 'holds', 'laid']), after = steps(['asked', 'holds', 'stands at 101.5 m'], ['drawn', 'fails', 'refused as a whole']);
  expect(firstDifference(before, after)).toMatchObject({ step: 'drawn', before: { is: 'holds' }, after: { is: 'fails' } });
  expect(firstDifference(before, before)).toBeNull();
  expect(lateDifference([{ of: 'late', says: '60 ground: 50 waiting', value: 60 }], [{ of: 'late', says: '4 ground: 4 waiting', value: 4 }])).toEqual({ ground: { before: 60, after: 4 } });
});
it('reads a check of doctor and of why', () => {
  const doctor = checkOf(['doctor', 'refused', 'work']);
  expect(doctor.words).toEqual(['doctor', '--quick']);
  expect(doctor.says({ checks: [{ of: 'at a cap', state: 'fails', says: 'x' }] })).toBeUndefined();
  expect(doctor.says({ checks: [{ of: 'refused work', state: 'fails', says: 'x' }] })).toBe('refused work: x');
  expect(checkOf(['why', '1', '2']).says({ steps: [{ is: 'fails' }], says: 'It stops' })).toBe('It stops');
  expect(() => checkOf(['look'])).toThrow('doctor or why');
});
