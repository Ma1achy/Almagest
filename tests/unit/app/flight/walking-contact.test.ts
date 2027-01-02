import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { FlightContact, type WalkingFrame } from '../../../../src/app/flight/walking-contact';
import type { Answer, PlaceAsked } from '../../../../src/universe/address/faces';
import type { Visitor } from '../../../../src/engine/simulate/solid/visitor';
import type { Contact } from '../../../../src/engine/simulate/solid/gives';

it('continues the walker at the requested clock times and shows a missing contact', async () => {
  const moments: bigint[] = [];
  const missing = { kind: 'part-not-in-yet', what: 'river' } as const;
  let ready = true;
  const contact = new FlightContact(async ({ moment }: PlaceAsked) => {
    moments.push(moment);
    if (!ready) return failed(missing);
    return succeeded({ step: (visitor: Visitor): Answer<Visitor> => succeeded({
      ...visitor, eye: [visitor.eye[0] + 1, visitor.eye[1], visitor.eye[2]], swims: true,
    }) });
  });
  let eyeM: [number, number, number] = [0, 0, 100];
  const moved: WalkingFrame[] = [];
  const apply = (frame: Answer<WalkingFrame>) => {
    if (frame.ok) { eyeM = frame.value.eyeM; moved.push(frame.value); } else expect(frame).toEqual(failed(missing));
  };
  const ask = { address: 'wood', gravityMS2: 10, ahead: [1, 0, 0] as [number, number, number], right: [0, 1, 0] as [number, number, number],
    move: { forward: 1, right: 0, up: 0, fast: false } };
  await Promise.all([
    contact.enqueue({ ...ask, moment: 4n }, () => eyeM, apply),
    contact.enqueue({ ...ask, moment: 5n }, () => eyeM, apply),
  ]);
  expect(moments).toEqual([4n, 5n]);
  expect(moved.map(frame => frame.eyeM)).toEqual([[1, 0, 100], [2, 0, 100]]);
  expect(moved.at(-1)?.floating).toBe(true);
  ready = false;
  await contact.enqueue({ ...ask, moment: 6n }, () => eyeM, apply);
  expect(moved).toHaveLength(2);
});

it('does not move the eye after leaving while contact is in flight', async () => {
  let deliver: ((contact: Answer<Pick<Contact, 'step'>>) => void) | undefined;
  const contact = new FlightContact(() => new Promise(done => { deliver = done; }));
  const replies: Answer<WalkingFrame>[] = [];
  const pending = contact.enqueue({ address: 'wood', moment: 0n, gravityMS2: 10, ahead: [1, 0, 0], right: [0, 1, 0],
    move: { forward: 1, right: 0, up: 0, fast: false } }, () => [0, 0, 100], reply => { replies.push(reply); });
  await Promise.resolve();
  expect(deliver).toBeTypeOf('function');
  contact.clear();
  deliver!(succeeded({ step: visitor => succeeded(visitor) }));
  await pending;
  expect(replies).toEqual([]);
});

it('opens the ground once for all strides of one moment', async () => {
  let opened = 0;
  const contact = new FlightContact(async () => { opened++; return succeeded({ step: visitor => succeeded(visitor) }); });
  const stride = (address: string, moment: bigint) => contact.enqueue({ address, moment, gravityMS2: 10, ahead: [1, 0, 0], right: [0, 1, 0],
    move: { forward: 1, right: 0, up: 0, fast: false } }, () => [0, 0, 100], () => {});
  for (let i = 0; i < 5; i++) await stride('wood', 7n);
  expect(opened).toBe(1);
  await stride('wood', 8n);
  await stride('shore', 8n);
  expect(opened).toBe(3);
  contact.clear();
  await stride('shore', 8n);
  expect(opened).toBe(4);
});

it('opens new footing when the saved ground changes while the clock is paused', async () => {
  let opened = 0;
  const changes = { version: 0 };
  const contact = new FlightContact(async () => {
    opened++;
    return succeeded({ step: visitor => succeeded(visitor) });
  }, () => changes);
  const at = { address: 'ground', moment: 7n, gravityMS2: 10, ahead: [1, 0, 0], right: [0, 1, 0],
    move: { forward: 1, right: 0, up: 0, fast: false } } satisfies Parameters<FlightContact['enqueue']>[0];
  await contact.enqueue(at, () => [0, 0, 100], () => {});
  changes.version++;
  await contact.enqueue(at, () => [0, 0, 100], () => {});
  expect(opened).toBe(2);
});
