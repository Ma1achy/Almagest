import { expect, it } from 'vitest';
import { serve } from '../../../src/universe/serve';
import type { Reply } from '../../../src/universe/web/pool';

it('does not begin a survey that was stopped while its maker was loading', async () => {
  const told: Reply[] = [], ask = serve(reply => { told.push(reply); });
  await ask({ id: 0, method: 'open', args: [{ seed: 1 }] });
  const survey = ask({ id: 7, method: 'survey', args: [{}] });
  await ask({ id: 0, method: 'stop', args: [7] });
  await survey;
  expect(told).toEqual([{ id: 7 }]);
});
