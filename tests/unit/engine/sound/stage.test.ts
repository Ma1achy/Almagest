import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { emit, stripOf } from '../../../../src/engine/sound/emit';
import type { StripAnswer } from '../../../../src/engine/sound/mix/strips/make.worker';
import type { WorkletCommand } from '../../../../src/engine/sound/mix/protocol';
import { pageDoors, SoundStage, type Doors } from '../../../../src/engine/sound/stage';
import { steps } from '../../../../src/universe/time/clock';
import { scene, source, towards, way } from './mix/ears-kit';

function doors(card = true): Doors & { sent: WorkletCommand[]; opened: number; stripsAsked: number } {
  const all = { sent: [] as WorkletCommand[], opened: 0, stripsAsked: 0,
    async open() {
      all.opened++;
      return card ? succeeded({ rateHz: 48000, send: (told: WorkletCommand) => { all.sent.push(told); }, wake: async () => succeeded(undefined), rest: async () => {}, close: async () => {} }) : failed({ kind: 'no-sound-card' as const, says: 'none here' });
    },
    maker: (done: (answer: StripAnswer) => void) => ({ ask: ({ wanted, medium }: Parameters<ReturnType<Doors['maker']>['ask']>[0]) => { all.stripsAsked += wanted.length; for (const want of wanted) done(stripOf(emit, want, medium)); }, stop: () => {} }) };
  return all;
}
const wind = scene([way('a', towards(0), 5)], { sources: [source('a', 'wind-leaves')] });

it('opens nothing and sends nothing before a press', () => {
  const door = doors(), stage = new SoundStage(door);
  stage.update(wind, steps(10), 1);
  stage.turnHead({ forward: [0, 0, -1], up: [0, 1, 0] });
  expect([door.opened, door.sent.length, stage.state]).toEqual([0, 0, 'silent']);
});
it('sends scenes after it, and each strip once', async () => {
  const door = doors(), stage = new SoundStage(door);
  expect(await stage.press()).toEqual(succeeded('open'));
  stage.update(wind, steps(10), 1);
  const asked = door.stripsAsked;
  stage.update(wind, steps(10.01), 1);
  expect(asked).toBeGreaterThan(3);
  expect(door.stripsAsked).toBe(asked);
  expect(door.sent.filter(s => s.type === 'strip')).toHaveLength(asked);
  expect(door.sent.filter(s => s.type === 'scene')).toHaveLength(2);
});
it('says why when there is no sound card', async () => {
  expect(await new SoundStage(doors(false)).press()).toEqual(failed({ kind: 'no-sound-card', says: 'none here' }));
});
it('keeps the fault of a sound nobody knows', async () => {
  const stage = new SoundStage(doors());
  await stage.press();
  stage.update(scene([way('a', towards(0), 5)], { sources: [source('a', 'no such thing')] }), 0n, 1);
  expect(stage.fault).toEqual({ kind: 'no-such-sound', name: 'no such thing' });
});
it('sends nothing while the page is hidden, and the time that is when it comes back', async () => {
  const door = doors(), stage = new SoundStage(door);
  await stage.press();
  await stage.hide(true);
  stage.update(wind, steps(10), 1);
  expect(door.sent.some(s => s.type === 'scene')).toBe(false);
  await stage.hide(false);
  stage.update(wind, steps(20), 1);
  expect(door.sent.find(s => s.type === 'scene')).toMatchObject({ clock: { secLo: 20 } });
});

it('shares one opening and releases its card and strip maker once', async () => {
  const door = doors(), stage = new SoundStage(door);
  const open = door.open, maker = door.maker;
  let closed = 0, started = 0, stopped = 0;
  door.open = async told => {
    const card = await open(told);
    return card.ok ? succeeded({ ...card.value, close: async () => { closed++; } }) : card;
  };
  door.maker = done => {
    started++;
    return { ...maker(done), stop: () => { stopped++; } };
  };
  expect(await Promise.all([stage.press(), stage.press()])).toEqual([succeeded('open'), succeeded('open')]);
  await stage.close();
  expect([door.opened, started, closed, stopped]).toEqual([1, 1, 1, 1]);
});

it('closes a card whose worklet cannot load', async () => {
  let closed = 0;
  class RefusedContext {
    audioWorklet = { addModule: async () => { throw new Error('worklet refused'); } };
    async close() { closed++; }
  }
  vi.stubGlobal('AudioContext', RefusedContext);
  try {
    expect(await pageDoors.open(() => {})).toMatchObject(failed({ kind: 'no-sound-card', says: 'Error: worklet refused' }));
    expect(closed).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('leaves sound hidden and exposes the failure when the card cannot wake', async () => {
  const door = doors(), stage = new SoundStage(door), open = door.open;
  const failure = failed({ kind: 'no-sound-card', says: 'resume refused' });
  let waking = 0;
  door.open = async told => {
    const card = await open(told);
    return card.ok ? succeeded({ ...card.value, wake: async () => waking++ === 0 ? succeeded(undefined) : failure }) : card;
  };
  await stage.press();
  await stage.hide(true);
  await stage.hide(false);
  expect(stage.state).toBe('hidden');
  expect(stage.fault).toEqual(failure.error);
  stage.update(wind, steps(10), 1);
  expect(door.sent.some(s => s.type === 'scene')).toBe(false);
});

it('waits for an opening already started before closing', async () => {
  const door = doors(), stage = new SoundStage(door), open = door.open;
  let closed = 0;
  door.open = async told => {
    const card = await open(told);
    return card.ok ? succeeded({ ...card.value, close: async () => { closed++; } }) : card;
  };
  await Promise.all([stage.press(), stage.close()]);
  expect([stage.state, closed]).toEqual(['silent', 1]);
});
