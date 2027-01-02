import { expect, it, vi } from 'vitest';
import { GalaxyMatters } from '../../../../../../src/engine/render/volume/scene/matters';
import { NONE } from '../../../../../../src/universe/common';

it('lets go of the matter of a galaxy that left the view, keeps what is seen and what was asked for ahead, and asks again when it comes back', () => {
  const asked: { address: string; signal: AbortSignal }[] = [];
  const queue = { request: (_: unknown, __: unknown, { address }: { address: string }, ___: unknown, signal: AbortSignal) => { asked.push({ address, signal }); return new Promise(() => {}); }, peek: () => undefined };
  const matters = new GalaxyMatters({ seed: 1, how: NONE } as never, vi.fn(), () => 0, queue as never);
  const picture = (...seen: string[]) => { matters.begin(); for (const address of seen) matters.prepare(address, 0n, 40); };
  const going = () => asked.filter(({ signal }) => !signal.aborted).map(({ address }) => address);
  matters.prepare('ahead', 0n);
  picture('left', 'seen');
  picture('left', 'seen');
  expect(going()).toEqual(['ahead', 'left', 'seen']);
  picture('seen');
  picture('seen');
  expect(going()).toEqual(['ahead', 'seen']);
  picture('left', 'seen');
  expect(going()).toEqual(['ahead', 'seen', 'left']);
});

it('asks for the matter of a galaxy by what it changes in the picture of that moment', () => {
  const told: (() => number)[] = [];
  const queue = { request: (...ask: unknown[]) => { told.push(ask[5] as () => number); return new Promise(() => {}); }, peek: () => undefined };
  const matters = new GalaxyMatters({ seed: 1, how: NONE } as never, vi.fn(), () => 0, queue as never);
  matters.begin();
  matters.prepare('dark', 0n, 40);
  matters.prepare('by day', 0n, 40, 1e-8);
  expect(told.map(errorPx => errorPx())).toEqual([40, 4e-7]);
  matters.prepare('by day', 0n, 40, 1);
  expect(told.map(errorPx => errorPx())).toEqual([40, 40]);
});
