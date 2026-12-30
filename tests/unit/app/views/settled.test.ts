import { valueOf } from '../../names/value';
import { expect, it, vi } from 'vitest';
import { drawsOnBare, bareView, viewOptions } from '../../../../src/app/views/cards.dev';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { views } from '../../../../src/engine/render/views/debug/views.dev';
import { chooseFields, fieldList } from '../../../../src/search/field/list.dev';
import type { BareSession } from '../../../../src/session/index';
import { plugs } from '../../../../src/session/plug/cards';
import { askBare } from '../../../../src/ui/agent/serve.dev';
import { settled } from '../../../../src/ui/agent/settled.dev';
import { onBare } from '../../../../src/ui/verbs.mjs';
import { visit } from '../../session/visit';
import { sessionFor } from '../../engine/render/frame/session';

const still = { async turn() {} };
const noSteer = async () => undefined;

function quiet() {
  const session = sessionFor(1, defaultCamera(1, 1));
  session.uncapped = true;
  const flat = { waiting: false, numbers: { late: 0 }, host: { stats: { frame: 0 } }, answer: { reading: { late: [] as string[], eye: { address: 'a' } } } };
  session.hosts.flat = flat as unknown as BareSession['flat'];
  return session;
}
const ask = (session: BareSession, words: string) => askBare(session, words.split(' '), noSteer, still);

it('is settled only when nothing is under way and nothing is late', async () => {
  const session = quiet();
  expect(await settled(session, still, 100)).toEqual({ ok: true, value: true });
  session.flat!.answer!.reading.late = ['web', 'ground 3'];
  expect(await settled(session, { turn: () => new Promise(done => setTimeout(done, 5)) }, 30))
    .toEqual({ ok: false, error: { kind: 'late', late: ['web', 'ground 3'], seconds: 0.03 } });
  expect((await ask(session, 'view volume --within 0.03')).value).toMatchObject({ after: 'volume', late: ['web', 'ground 3'] });
});

it('names what is late when the crew never ends', async () => {
  vi.stubGlobal('__ALMAGEST_VERSION__', '0');
  const previousScope = globalThis.self;
  const { session, turn } = await visit(undefined, 320, 200, 'never ends');
  const until = performance.now() + 30_000;
  while (!session.flat?.answer && performance.now() < until) await turn();
  expect(session.flat?.answer).toBeDefined();
  expect(globalThis.self).toBe(previousScope);
  const pending = () => ['crew.worker.ts #2: web tiles / fill (job 7)'];
  const done = await settled(session, { turn, pending }, 4000);
  expect(done.ok).toBe(false);
  if (!done.ok) {
    expect(done.error.late.filter(label => !pending().includes(label)).join(' ')).toMatch(/web|galaxies/);
    expect(done.error.late).toContain(pending()[0]);
  }
  session.gpu.close();
  vi.unstubAllGlobals();
});

it('gives one answer for every view on the page and to the tool', async () => {
  vi.stubGlobal('__ALMAGEST_VERSION__', '0');
  const listed = (await ask(quiet(), 'views')).value.map((v: { id: string }) => v.id);
  const plugged = plugs.flatMap(plug => (plug.views ?? []).filter(view => view.order === undefined).map(view => plug.id + '/' + view.id));
  expect(listed).toEqual([...views.filter(drawsOnBare).map(v => v.id), ...plugged]);
  for (const { id, drawn } of viewOptions()) {
    expect(!!valueOf(bareView(id)), id).toBe(drawn);
    const answer = await ask(quiet(), 'view ' + id).then(() => true, () => false);
    expect(answer, id).toBe(drawn);
  }
  expect(listed).toContain('patches');
});

it('gives one answer for every field on the page and to the tool', async () => {
  vi.stubGlobal('__ALMAGEST_VERSION__', '0');
  for (const { id } of fieldList) {
    const session = quiet();
    await ask(session, 'view field ' + id);
    expect(session.debug.fields, id).toEqual(valueOf(chooseFields(id)));
  }
  await expect(ask(quiet(), 'view field no.such')).rejects.toThrow('No field');
});

it('puts a field away when any view is chosen, the plain one too', async () => {
  vi.stubGlobal('__ALMAGEST_VERSION__', '0');
  for (const next of ['bare', 'volume']) {
    const session = quiet();
    await ask(session, 'view field planet.warmth');
    expect(session.debug.fields?.list).toHaveLength(1);
    await ask(session, 'view ' + next);
    expect(session.debug.fields, next).toBeUndefined();
  }
});

it('has a handler for every verb of the bare engine that the tool does not answer itself', () => {
  const byTool = ['help', 'open', 'close', 'mcp', 'compare', 'diff', 'stats', 'sheet', 'shader', 'join-check'];
  const handled = plugs.flatMap(p => (p.verbs ?? []).filter(v => !v.notOnBare && !v.byTool).map(v => v.name)).sort();
  expect(handled).toEqual(Object.keys(onBare).filter(name => !byTool.includes(name)).sort());
});
