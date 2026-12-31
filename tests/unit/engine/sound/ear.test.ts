import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { address, around, walker } from './scape';
import { PageSound, type Ear, type PageHears } from '../../../../src/engine/sound/page';
import type { WorkletCommand } from '../../../../src/engine/sound/mix/protocol';
import type { Doors } from '../../../../src/engine/sound/stage';
import { Measurements } from '../../../../src/engine/sound/mix/measure';
import { Listener } from '../../../../src/engine/sound/around/scene';
import { powerOf } from '../../../../src/engine/sound/emit';

const ear = { address, ...walker };
const face = (pressurePa: number) => succeeded({
  around: async () => succeeded(around({ pressurePa }, { ...walker, speedMps: 0 })),
});

async function visit(hears: PageHears) {
  const sent: WorkletCommand[] = [];
  const doors: Doors = {
    open: async () => succeeded({ rateHz: 48000, send: command => { sent.push(command); }, wake: async () => succeeded(undefined), rest: async () => {}, close: async () => {} }),
    maker: () => ({ ask: () => {}, stop: () => {} }),
  };
  const page = new PageSound(hears, 5, () => 0n, doors);
  await page.press();
  return { page, scene: () => sent.flatMap(c => c.type === 'scene' ? [c.scene] : []).at(-1)! };
}

it('never supplies earth air while waiting, in vacuum or after a failed sample', async () => {
  let pressurePa = 0;
  const { page, scene } = await visit({ ear: () => ear, sound: async () => pressurePa < 0 ? failed({ kind: 'part-not-in-yet', what: 'weather' }) : face(pressurePa) });
  page.frame(1);
  expect(scene().soundMps).toBe(0);
  await page.settled();
  page.cue('ok');
  page.frame(2);
  expect(scene().pathCount).toBe(0);
  pressurePa = 101325;
  page.frame(9000);
  await page.settled();
  page.frame(9001);
  expect(scene().soundMps).toBeGreaterThan(300);
  pressurePa = -1;
  page.frame(18000);
  await page.settled();
  page.frame(18001);
  expect(scene().soundMps).toBe(0);
  expect(page.why).toContain('weather');
  await page.close();
});

it('discards a late answer when the ear has left', async () => {
  let current: Ear | undefined = ear;
  let reply!: (answer: ReturnType<typeof face>) => void;
  const pending = new Promise<ReturnType<typeof face>>(resolve => { reply = resolve; });
  const { page } = await visit({ ear: () => current, sound: () => pending });
  page.frame(1);
  current = undefined;
  page.frame(2);
  reply(face(101325));
  await page.settled();
  expect(page.why).not.toContain('sounds about');
  await page.close();
});

it('asks the worker once per cold spectrum and keeps the same per-band watts', async () => {
  const here = around({}), listener = new Listener(0);
  let count = 0;
  const render = () => listener.prepare(here, async ({ make, medium, start }) => {
    count++;
    return powerOf(make, medium, start);
  });
  const first = await render(), again = await render();
  expect(count).toBe(1);
  expect(first?.scene.sources).toEqual(new Listener(0).hear(here).scene.sources);
  expect(first).toEqual(again);
});

it('releases a pending spectrum with the worker fault and refuses further jobs', async () => {
  const jobs = new Measurements();
  const one = new Listener(0).prepare(around({}), query => jobs.ask(query, () => {}));
  jobs.stop('unreadable reply');
  expect((await one)?.silent.some(s => s.why.includes('unreadable reply'))).toBe(true);
  const two = await new Listener(0).prepare(around({}), query => jobs.ask(query, () => {}));
  expect(two?.scene.sources).toHaveLength(0);
  expect(two?.silent.some(s => s.why.includes('unreadable reply'))).toBe(true);
});

it('returns repeatable levels and mixer work at a place through the bare sound verb', async () => {
  const { aboutVerb } = await import('../../../../src/engine/sound/about-verb');
  const { sure } = await import('./ask');
  const here = around({});
  const take = async () => succeeded({ of: async () => succeeded({ around: async () => succeeded(here) }) });
  const asked = { args: ['about','90','0','1.3'], address, moment: 0n, take: take as never, flags: { seconds: '1' } };
  const answer = sure(await aboutVerb(asked));
  expect(answer).toMatchObject({ measured: {
    voices: 1, opsPerBlock: expect.any(Number), left: { bandsDb: expect.any(Array),
      modulation100ms: expect.any(Number), slopeDbPerOctave: expect.any(Number) },
  } });
  expect((await aboutVerb({ ...asked, flags: { seconds: '2000' } })).ok).toBe(false);
});

it('uses core vectors for diffuse echoes without loading the solid simulator', async () => {
  const source = (await import('../../../../src/engine/sound/mix/tail.ts?raw')).default;
  expect(source).not.toContain('simulate/solid/');
  const chamber = around({ walls: 3 });
  const ring = () => new Listener().hear(chamber).scene.tail;
  const tail = ring();
  expect(tail?.energy.some(row => row.some(level => level > 0))).toBe(true);
  expect(ring()).toEqual(tail);
});

it('measures camera cues in order on the strip worker without blocking the page', async () => {
  const measured: string[] = [];
  const doors: Doors = {
    open: async () => succeeded({ rateHz: 48000, send: () => {}, wake: async () => succeeded(undefined), rest: async () => {}, close: async () => {} }),
    maker: () => ({ ask: () => {}, stop: () => {}, measure: async query => {
      measured.push(query.make.law);
      return powerOf(query.make, query.medium, query.start);
    } }),
  };
  const page = new PageSound({ ear: () => undefined, sound: async () => face(0) }, 5, () => 0n, doors);
  await page.press();
  page.cue('ok');
  page.cue('up');
  expect(measured).toEqual([]);
  await page.settled();
  expect(measured).toEqual(['device-cue-ok', 'device-cue-up']);
  await page.close();
});
