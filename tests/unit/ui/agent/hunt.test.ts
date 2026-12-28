import { expect, it, vi } from 'vitest';
import { hunt } from '../../../../src/search/hunt';
import { huntRequest } from '../../../../src/search/hunt/request';
import { scan } from '../../../../src/search/hunt/ranking';
import type { VerbAsk } from '../../../../src/session/plug/contract';
import { NONE } from '../../../../src/universe/common';
import { parse } from '../../../../src/ui/verbs.mjs';
import { stoodFor, tileMpc } from '../../../../src/universe/web/stands';
import { DEEPEST } from '../../../../src/universe/catalogue/hosts';

function ask(words: string) {
  return { ...parse(['hunt', ...words.split(' ')]), how: NONE, moment: 0n, seed: 1 } as unknown as VerbAsk;
}

it('uses both the body and host predicates and rejects a partial match or a reversed range', () => {
  expect(huntRequest(ask('a ringed giant by a red star'))).toMatchObject({
    ok: true, value: { target: { kind: 'system', question: { ringed: true, aim: { of: 'world', kinds: expect.arrayContaining(['gas giant']) } },
      host: { aim: { of: 'star', kinds: expect.arrayContaining(['red dwarf']) } } } },
  });
  for (const bad of ['ringed giant by a planet', 'hole --seeds 7:6', 'edge --level 9', 'brightness --level 1', 'edge --budget 0'])
    expect(huntRequest(ask(bad)).ok).toBe(false);
  for (const text of ['a thick disc edge-on', 'an empty hole in a level', 'two neighbouring tiles that disagree', 'a leap in brightness between levels'])
    expect(huntRequest(ask(text)).ok).toBe(true);
});

it('ranks the same catalogue cells in the same order and measures the represented light lost when a cell opens', () => {
  const request = huntRequest(ask('brightness --budget 2 --n 2'));
  if (!request.ok) throw Error(request.error.kind);
  const run = () => {
    const steps = scan(request.value);
    for (;;) {
      const step = steps.next();
      if (!step.done) continue;
      if (!step.value.ok) throw Error(step.value.error.say);
      return step.value.value;
    }
  };
  const result = run();
  expect(result).toEqual(run());
  expect(result.checked).toBe(2);
  expect(result.matches).toHaveLength(2);
  const [first, second] = result.matches;
  expect(first!.score).toBeGreaterThanOrEqual(second!.score);
  expect(first!.facts.beforeSun).toBe(stoodFor(DEEPEST - 1).lightSun * tileMpc(DEEPEST) ** 3);
  expect(first!.score).toBe(Math.abs(Number(first!.facts.afterSun) - Number(first!.facts.beforeSun)));
});

it('stops a private search at its last reported progress and sends no travel command', async () => {
  const terminate = vi.fn(), postMessage = vi.fn();
  const worker = { terminate, postMessage, onmessage: (_: unknown) => {} };
  vi.stubGlobal('Worker', function () { return worker; });
  try {
    expect(await hunt(ask('hole --background'))).toMatchObject({ ok: true, value: { state: 'running' } });
    worker.onmessage({ data: { done: false, hunt: { checked: 7, seedsDone: 0, seeds: 1, found: 0, matches: [] } } });
    expect(await hunt(ask('progress'))).toMatchObject({ ok: true, value: { checked: 7 } });
    expect(await hunt(ask('stop'))).toMatchObject({ ok: true, value: { state: 'stopped', checked: 7 } });
    expect(terminate).toHaveBeenCalledOnce();
    expect(postMessage.mock.calls.map(([m]) => m.do)).toEqual(['hunt', 'hunt']);
  } finally {
    vi.unstubAllGlobals();
  }
});
