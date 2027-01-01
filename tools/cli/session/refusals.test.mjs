import { EventEmitter } from 'node:events';
import { expect, it } from 'vitest';
import { watchRefusals } from './refusals.mjs';

function visit(...texts) {
  const page = new EventEmitter(), said = [];
  let failed = false;
  const refusals = watchRefusals(page, { say: text => said.push(text), fail: () => { failed = true; } });
  for (const text of texts) page.emit('console', { text: () => text });
  refusals.end();
  return { said, failed };
}

it('says each refusal of the device on a line of its own and fails the visit', () => {
  const { said, failed } = visit('hello', "[Almagest GPU] The device refused the frame, at pass 'Water surface'. Binding 8 is missing\nnear here");
  expect(failed).toBe(true);
  expect(said[0]).toBe("GPU REFUSED The device refused the frame, at pass 'Water surface'. Binding 8 is missing | near here");
  expect(said[1]).toContain('Water surface');
});

it('lets a visit without refusals pass in silence', () => {
  expect(visit('hello', 'GPU STALL')).toEqual({ said: [], failed: false });
});
