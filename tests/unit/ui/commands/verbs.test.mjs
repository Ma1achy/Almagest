import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { start } from '../../../../tools/cli/session/driver.mjs';
import { answerFor } from '../../../../tools/cli/answer.mjs';
import { notOnBare, onBare, parse, verbs, wordsOf } from '../../../../src/ui/verbs.mjs';

let engine;
beforeAll(async () => { engine = await start(parse(['open', '--on', 'twin', '--size', '64x48', '--change', 'imagined=1,peoples=1'])); });
afterAll(() => engine?.close());
const ask = async words => { const list = wordsOf(words); return (await answerFor(parse(list), list, engine)).data; };
/** What was asked is done though something far off is still late: the page says so in its refusal. */
const done = async words => { try { return await ask(words); } catch (error) { if (!/Still late/.test(error.message)) throw error; } };
const where = () => ask('where'), state = () => ask('state');

it('opens the universe directly without an engine selector', () => {
  expect(parse(['open', '--seed', '17']).flags.seed).toBe('17');
  expect(() => parse(['open', '--bare'])).toThrow();
});

it('every verb is answered on the bare engine, or says why not', () => {
  for (const { name } of verbs) expect(Object.hasOwn(onBare, name) !== Object.hasOwn(notOnBare, name), name).toBe(true);
  for (const [name, why] of Object.entries(notOnBare)) { expect(why.length, name).toBeGreaterThan(20); expect(() => parse([name])).toThrow(why); }
});

describe('what a verb says it did has happened', () => {
  it('tp', async () => {
    const told = await ask('tp 1 2 3');
    expect(told.at).toEqual([1, 2, 3]);
    expect((await where()).flyPos).toEqual([1, 2, 3]);
  });
  it('orbit', async () => { await done('orbit'); expect((await where()).mode).toBe('orbit'); });
  it('speed', async () => {
    const { beforeMs, afterMs } = await ask('speed 2');
    expect(afterMs / beforeMs).toBeCloseTo(2, 6);
    expect((await ask('speed')).speedMs).toBeCloseTo(afterMs, 6);
  });
  it('set and read', async () => {
    expect((await where()).mode).toBe('orbit');
    await expect(ask('set camera.fovYDeg 40')).rejects.toThrow(/fly mode/);
    await ask('tp 1 2 3');
    expect((await where()).mode).toBe('fly');
    await expect(ask('set camera.zoom 2')).rejects.toThrow(/orbit mode/);
    await ask('set camera.fovYDeg 40');
    expect(await ask('read camera.fovYDeg')).toBe(40);
    await expect(ask('set camera.fovYDeg 400')).rejects.toThrow(/0.001 to 170/);
    await expect(ask('set camera.colour 4')).rejects.toThrow(/Unknown setting/);
    await done('orbit');
  });
  it('debug', async () => {
    await ask('debug on');
    expect(await state()).toMatchObject({ view: 'volume', debug: { showAxesAndDustBox: true } });
    await ask('debug off');
    expect(await state()).toMatchObject({ view: 'bare', debug: { showAxesAndDustBox: false } });
  });
  it('time', async () => { const before = (await state()).seconds; await done('time step 5 --within 1'); expect((await state()).seconds).toBe(before + 5); });
  it('turn', async () => { const before = await where(); await done('turn 20 -10 --within 1'); expect((await where()).azimuthDeg).not.toBe(before.azimuthDeg); });
  it('check, which fails when it should', async () => {
    expect(await ask('check camera.widthPx=64')).toMatchObject({ pass: true });
    await expect(ask('check camera.widthPx=65')).rejects.toThrow(/Check failed/);
  });
  it('lod of one level, and of none that there is', async () => {
    const all = (await ask('lod')).levels, [one] = Object.keys(all);
    expect(Object.keys((await ask('lod ' + one)).levels)).toEqual([one]);
    await expect(ask('lod nothing')).rejects.toThrow(/Nothing of nothing/);
  });
  it('seed and settings, which are those it was opened with', async () => {
    expect((await ask('seed')).settings).toMatchObject({ imagined: 1, peoples: 1 });
    await expect(ask('seed 18')).rejects.toThrow(/open --seed/);
  });
  it('export and clear', async () => {
    const { text } = await ask('export');
    expect(text).toContain('tp 1 2 3');
    expect(text).toMatch(/seed 18\n {2}Another seed/);
    expect((await ask('clear')).cleared).toBeGreaterThan(5);
    expect((await ask('export')).lines).toBe(0);
  });
  it('survey', async () => expect((await ask('survey systems --n 5')).rows).toHaveLength(5));
});

it('the doctor says a line for each part, what is healthy, late or fails', async () => {
  const words = ['doctor'], told = await answerFor(parse(['doctor']), words, engine);
  expect(told.data.lines).toHaveLength(told.data.checks.length);
  expect(told.data.checks.map(check => check.of)).toEqual(expect.arrayContaining(['graphics', 'frames', 'errors', 'the clock', 'memory', 'systems']));
  expect(told.data.checks).toContainEqual(expect.objectContaining({ of: 'doors', state: 'healthy' }));
  expect(told.data.lines.join('\n')).toMatch(/late +what is wanted: \d+ late/);
  expect(told.summary.fails).toBe('nothing');
});
