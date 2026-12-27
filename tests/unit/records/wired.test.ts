import { expect, it } from 'vitest';
import { askBare } from '../../../src/ui/bare-agent';
import { verbs } from '../../../src/ui/verbs.mjs';

const session = { obs: { universeSeed: 1 }, clock: { now: 0n }, camera: { width: 1, height: 1 }, debug: {}, renderer: { bare: true } } as unknown as Parameters<typeof askBare>[0];
const noSteer: Parameters<typeof askBare>[2] = () => Promise.resolve(undefined);

it('the bare page answers records, by its own example, and says why it refuses', async () => {
  const verb = verbs.find(v => v.name === 'records')!;
  expect(verb.bare).toBe(true);
  const { value } = await askBare(session, verb.example.split(' '), noSteer);
  expect(value).toMatchObject({ author: 'grown', bases: [{ id: 'building:alpine-loft', share: 1 }] });
  await expect(askBare(session, ['records', 'vary', 'nobody'], noSteer)).rejects.toThrow('No design is called nobody');
});
