import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { selectView } from '../../../../src/engine/render/views/view-choice.dev';
import { whyLate } from '../../../../src/session/agent-tools/why.dev';
import { picked } from '../../../../src/session/inquiry/pick';
import { LAWS } from '../../../../src/session/inquiry/laws';
import { askBare } from '../../../../src/ui/agent/serve.dev';
import { NONE } from '../../../../src/universe/common';
import { visit } from '../visit';

vi.mock('../../../../src/session/web/reach', async original => ({ ...await original<typeof import('../../../../src/session/web/reach')>(), REACH: [0, 0, 0, 0, 0, 1, 1] }));

let page: Awaited<ReturnType<typeof visit>>;
const ask = async <T = { summary: string }>(words: string) =>
  (await askBare(page.session, words.split(' '), () => Promise.resolve(undefined), { turn: page.turn })).value as T;

interface Told { summary: string; holds: boolean; hit: { level: string; address: string; pixel: number[] }; law: { at: string }[]; jobs: unknown[] }

beforeAll(async () => {
  page = await visit();
  selectView(page.session, 'bare');
});
afterAll(() => { vi.unstubAllGlobals(); });

describe('tools for agents on the bare page', () => {
  it('says before the first picture that late is not 0', async () => {
    expect((await ask<Told>('until late=0 --within 0.001')).holds).toBe(false);
  });
  it('tells what is under way while the picture is not done', async () => {
    page.session.markDirty();
    await page.turn();
    expect((await ask<Told>('why-late')).summary).not.toMatch(/^Nothing/);
  });
  it('waits until the state holds', async () => {
    await page.settle();
    const reading = await ask<Told>('until late=0 --within 60');
    expect(reading.holds, reading.summary).toBe(true);
  });
  it('distinguishes a finished picture from the work still queued', async () => {
    const reading = await ask<Told>('why-late --all');
    if (reading.jobs.length) expect(reading.summary).toContain(`0 late in the picture (none); ${reading.jobs.length} jobs`);
    else expect(reading.summary).toBe('Nothing is late in this picture and no job is under way');
  });
  it('names what is at a pixel and finds it there again', async () => {
    const first = await ask<Told>('what');
    const [x, y] = first.hit.pixel;
    expect((await ask<Told>(`what ${x} ${y}`)).hit.address).toBe(first.hit.address);
  });
  it('gives the line of code that drew it', async () => {
    const [law] = (await ask<Told>('what')).law;
    const [file, line] = law!.at.split(':');
    expect(readFileSync(file!, 'utf8').split('\n')[Number(line) - 1]).toContain('flat(');
  });
  it('tells the thing that a mark, a line or a triangle belongs to', async () => {
    const camera = { ...page.session.camera, width: 756, height: 474 };
    const frames = page.session.flightFrames(), out = new FlatScene(), space = out.space(frames.scene);
    out.owners = new Map();
    out.by = 'herb 7';
    out.mark(space, 0, 0, 0, 0xffffffff, 4);
    out.by = '';
    const selection = { out, scene: null, about: () => ({ kind: 'herb' }) } as unknown as Parameters<typeof picked>[0];
    const reading = { choices: [], chosen: {}, late: [], made: [] } as unknown as Parameters<typeof picked>[2];
    const found = await picked(selection, { camera, frames } as Parameters<typeof picked>[1], reading, { of: 'what', name: 'herb' });
    expect(found.hit).toMatchObject({ thing: 'herb 7', drawnAs: 'mark', pixel: [camera.width / 2, camera.height / 2] });
  });
  it('names the numbers it has when asked for one it has not', async () => {
    await expect(ask('until lateness=0')).rejects.toThrow('No number called lateness. Names: ');
  });
});

it('says that nothing is late and no job is under way when the picture and queue are both idle', async () => {
  const answer = await whyLate({
    args: [], flags: {}, address: null, moment: 0n, seed: 1, how: NONE,
    take: async face => failed({ kind: 'not-in-yet', face, asker: 'why-late test' }),
    live: {
      numbers: () => ({ late: 0 }), failure: () => '', ms: () => 0, turn: async () => {},
      inquire: async () => succeeded({ late: [], jobs: [], failing: [], faults: [] }),
    },
  });
  expect(answer).toMatchObject({ ok: true, value: { summary: 'Nothing is late in this picture and no job is under way', jobs: [] } });
});

it('says that the device refuses the frames, and why, when nothing is late', async () => {
  const why = 'Binding size (143000000) is larger than the maximum binding size (134217728).';
  const answer = await whyLate({
    args: [], flags: {}, address: null, moment: 0n, seed: 1, how: NONE,
    take: async face => failed({ kind: 'not-in-yet', face, asker: 'why-late test' }),
    live: {
      numbers: () => ({ late: 0 }), failure: () => 'a part of the page said this', refusal: () => ({ frames: 7, why }), ms: () => 0, turn: async () => {},
      inquire: async () => succeeded({ late: [], jobs: [], failing: [], faults: ['the worker said this'] }),
    },
  });
  expect(answer).toMatchObject({ ok: true, value: { summary: expect.stringMatching(/^The device refuses the frames \(7 so far\)/), refused: why, faults: ['a part of the page said this', 'the worker said this'] } });
});

it('points at lines of code that are there', async () => {
  const gone = [];
  for (const [, file, text, at] of Object.values(LAWS).flat()) if (!(await text()).includes(at)) gone.push(`${file}: ${at}`);
  expect(gone).toEqual([]);
});
