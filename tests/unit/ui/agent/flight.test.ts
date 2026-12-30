import { expect, it } from 'vitest';
import { firstDifference } from '../../../../src/ui/agent/tape.dev';

const stand = (x: string) => ({ moment: '0', camera: `{"flyPos":["${x}"]}`, address: 'a', body: null });
const tape = (end: string) => ({ seed: 1, recipe: '{}', start: stand('f3ff0000000000000'), steps: [{ words: ['turn', '1'], clock: '0', to: stand(end) }] });

it('finds two recordings the same only when every bit is', () => {
  expect(firstDifference(tape('f3ff0000000000000'), tape('f3ff0000000000000'))).toBeUndefined();
  const apart = firstDifference(tape('f3ff0000000000000'), tape('f3ff0000000000001'));
  expect(apart).toMatchObject({ step: 0, differs: ['camera.flyPos'] });
  expect(apart!.largestShare).toBeGreaterThan(0);
  expect(apart!.largestShare).toBeLessThan(1e-15);
});
