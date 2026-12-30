import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { askBare } from '../../../../../src/ui/agent/serve.dev';
import { verbs } from '../../../../../src/ui/verbs.mjs';
import { sessionFor } from '../../../engine/render/frame/session';

const session = sessionFor(1, defaultCamera(1, 1));
const noSteer: Parameters<typeof askBare>[2] = () => Promise.resolve(undefined);

it('the bare page answers records, by its own example, and says why it refuses', async () => {
  const verb = verbs.find(v => v.name === 'records')!;
  expect(verb.bare).toBe(true);
  const { value } = await askBare(session, verb.example.split(' '), noSteer);
  expect(value).toMatchObject({ author: 'grown', bases: [{ id: 'building:alpine-loft', share: 1 }] });
  await expect(askBare(session, ['records', 'vary', 'nobody'], noSteer)).rejects.toThrow('No design is called nobody');
});
