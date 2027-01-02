import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { parse } from '../../../../src/ui/verbs.mjs';
import { addressKey, galaxyAddrKey } from '../../../../src/names/change/address';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { makeGroundTile } from '../../../../src/names/place/ground-tile';
import { buildSave, saveHash } from '../../../../src/names/saving/write';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { listPlugs, verbNamed, viewNamed } from '../../../../src/session/plug/register';
import { withPlugged } from '../../../../src/session/plug/fields';
import saving from '../../../../src/session/saving/plug';
import { savingFor } from '../../../../src/session/saving/registry';
import { savingDoctor } from '../../../../src/session/saving/doctor';
import { saveSight } from '../../../../src/session/saving/sight';
import { saveRoute } from '../../../../src/session/saving/routes';
import { applyGroundEdit, groundSampleDirection } from '../../../../src/session/saving/ground-edit';
import { ChangeMarks } from '../../../../src/session/saving/changes';
import { BareChanges } from '../../../../src/session/saving/kept-changes';
import { designsInStore } from '../../../../src/session/saving/designs';
import { routesInStore } from '../../../../src/session/saving/routes';
import { sightInStore } from '../../../../src/session/saving/sight';
import type { BareSession } from '../../../../src/session/index';
import type { Plug } from '../../../../src/session/plug/contract';
import type { SavingRequest, SavingVisit } from '../../../../src/session/saving/visit';
import { changeVerb } from '../../../../src/ui/saving/changes-verbs.dev';
import { EARTH } from '../../../../src/makers/land/terrain/history/world';
import type { Crust } from '../../../../src/makers/land/planet-sites/living/gives';
import type { Minerals } from '../../../../src/makers/land/minerals/gives';
import planet from '../../../../src/kinds/land/planet/plug';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { keyOf } from '../../../../src/universe/catalogue/index';
import { RECIPE_VERSION } from '../../../../src/makers/shared/records/form';
import type { StarAt } from '../../../../src/names/place/where';
import type { FieldSite } from '../../../../src/search/field/site';

const star: StarAt = { seed: 101, at: [0.25, -0.15, 0.01], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] };
const body = { galaxy: HOME, star, body: 'A1' };
const bodyKey = addressKey(body);
const galaxyKey = galaxyAddrKey(HOME);

function value<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

it('gives changes from the saving plug directly on a seeded universe, with fields, view, and healthy doctor', async () => {
  expect(listPlugs(NONE).find(entry => entry.id === 'saving')).toMatchObject({
    id: 'saving',
    has: expect.arrayContaining(['fields', 'views', 'verbs', 'gives', 'doctor']),
  });
  expect(viewNamed('saving/marks')).toMatchObject({ id: 'saving/marks', label: 'Saved changes' });

  const { fields } = await withPlugged([], [saving]);
  const heightField = fields.find(field => field.id === 'ground.editHeight')!;
  const countField = fields.find(field => field.id === 'universe.savedChanges')!;
  expect(heightField.unit).toBe('m');
  expect(countField.unit).toBe('count');

  const store = new UniverseChanges({ seed: 11 });
  store.clock = () => 15n;
  const tileAddr = { ...body, ground: { face: 0, level: 1, i: 0, j: 0 } };
  value(applyGroundEdit(store, tileAddr, [{ x: 10, y: 12, deltaM: 6.5 }]));
  value(saveSight(store, HOME, { mode: 'light-running' }));
  value(saveRoute(store, { id: 'run1', from: { galaxy: HOME }, to: bodyKey, mode: 'coast', departMoment: 15n }));

  const { plug } = savingFor(store, plugs);
  const cards = plugs.map(card => card.id === 'saving' ? { ...card, gives: plug.gives } : card);
  const take = facesFor(cards, { seed: 11, how: NONE })(plug);

  const dir = groundSampleDirection(tileAddr.ground, 10, 12);
  const heightSampler = value(await heightField.from!({ address: bodyKey, moment: 15n }, take));
  expect(heightSampler({ point: { dir }, time: 15n } as unknown as FieldSite)).toBeCloseTo(6.5, 3);
  expect(heightField.sample!({ point: { dir }, land: () => ({ edits: store.folded().tiles }) } as unknown as FieldSite)).toBeCloseTo(6.5, 3);

  const countSampler = value(await countField.from!({ address: galaxyKey, moment: 15n }, take));
  expect(countSampler({ time: 15n } as unknown as FieldSite)).toBe(2);
  expect(countSampler({ time: 14n } as unknown as FieldSite)).toBe(0);

  const groundCountSampler = value(await countField.from!({ address: addressKey(tileAddr), moment: 15n }, take));
  expect(groundCountSampler({ time: 15n } as unknown as FieldSite)).toBe(1);
  expect(groundCountSampler({ time: 14n } as unknown as FieldSite)).toBe(0);

  const check = await savingDoctor({ seed: 11, address: galaxyKey, moment: 15n, how: NONE }, take);
  expect(check.state).toBe('healthy');
  expect(check.says).toContain('4/4 undo ok');
});

it('answers change, changes, undo, redo, why, overlay, link and file directly through SavingVisit without page!', async () => {
  const store = new UniverseChanges({ seed: 13 });
  store.clock = () => 20n;
  const moved = vi.fn();
  const savingVisit: SavingVisit = {
    changes: store,
    moved,
    undo: () => store.undo(),
    redo: () => store.redo(),
    universes: async () => succeeded({ universes: [{ id: 0, name: 'First' }] }),
  };
  const { plug } = savingFor(store, plugs);
  const cards = plugs.map(card => card.id === 'saving' ? { ...card, gives: plug.gives } : card);
  const take = facesFor(cards, { seed: 13, how: NONE })(plug);
  const baseAsk = (args: string[], flags: Record<string, string> = {}): SavingRequest => ({
    args, flags, seed: 13, how: NONE, moment: 20n, address: galaxyKey, take, saving: savingVisit,
  });

  const changeCard = verbNamed('change')!.card;
  const changesCard = verbNamed('changes')!.card;
  const undoCard = verbNamed('undo')!.card;
  const redoCard = verbNamed('redo')!.card;
  const universesCard = verbNamed('universes')!.card;

  expect(value(await changeCard.answer(baseAsk(['sight', 'light-stopped'], {
    stopped: '20', 'stopped-cell': '2,-1,3', 'stopped-offset': '10,20,30',
  })))).toMatchObject({ address: galaxyKey, sight: 'light-stopped@20@2,-1,3@10,20,30' });

  expect(value(await changeCard.answer(baseAsk(['route', 'trip1'], {
    address: bodyKey, to: galaxyKey, mode: 'burn', push: '9.81', depart: '20', label: 'First Hop',
    'from-spot': '10,20', 'to-spot': '-5,30', pad: '10.1,20.1',
  })))).toMatchObject({ address: bodyKey, route: { id: 'trip1', name: 'First Hop', mode: 'burn' } });
  expect(value(routesInStore(store, bodyKey))).toHaveLength(1);

  expect(value(await changeCard.answer(baseAsk(['design', 'var1'], {
    address: bodyKey, 'design-base': 'building:alpine-loft', label: 'Hill Loft',
    recipe: JSON.stringify({ numbers: { width: 9 }, choices: { roof: 'gable' }, lent: [{ slot: 'door', from: 'building:cabin', fromSlot: 'door' }] }),
  })))).toMatchObject({ address: bodyKey, design: { id: 'var1', name: 'Hill Loft' } });
  expect(value(designsInStore(store, bodyKey))[0]!.recipe.numbers).toEqual({ width: 9 });

  expect(value(await changeCard.answer(baseAsk(['ground', '0', '1', '0', '0', '4', '5', '3.5'], {
    address: bodyKey,
  })))).toMatchObject({ address: bodyKey, deltaM: 3.5 });

  expect(value(await changesCard.answer(baseAsk(['why', galaxyKey])))).toMatchObject({
    address: galaxyKey,
    count: 1,
    reasons: [expect.objectContaining({ kind: 'sight' })],
  });
  expect(value(await changesCard.answer(baseAsk(['why', bodyKey])))).toMatchObject({
    address: bodyKey,
    count: 2,
    reasons: expect.arrayContaining([
      expect.objectContaining({ kind: 'route' }),
      expect.objectContaining({ kind: 'design' }),
    ]),
  });

  expect(value(await changesCard.answer(baseAsk(['overlay', bodyKey])))).toMatchObject({
    viewId: 'saving/marks',
    counts: { total: 2, routes: 1, designs: 1 },
  });

  const exportedLink = value(await changesCard.answer(baseAsk(['link']))) as { link: string };
  expect(exportedLink).toMatchObject({ link: expect.stringMatching(/^#save=/) });
  expect(value(await changesCard.answer(baseAsk(['file'])))).toMatchObject({ json: expect.stringContaining('"almagest":"universe"') });
  expect(value(await changesCard.answer(baseAsk(['open', exportedLink.link])))).toMatchObject({ refused: [] });
  expect(value(await universesCard.answer(baseAsk([])))).toEqual({ universes: [{ id: 0, name: 'First' }] });

  expect(value(await undoCard.answer(baseAsk([])))).toMatchObject({ canRedo: true });
  expect(value(await redoCard.answer(baseAsk([])))).toMatchObject({ canUndo: true });

  expect(await undoCard.answer({ args: [], flags: {}, seed: 13, how: NONE, moment: 20n, address: galaxyKey, take })).toMatchObject({
    ok: false, error: { kind: 'part-not-in-yet' },
  });

  expect(() => parse(['change', 'route', 'r1', '--push', '0'])).toThrow('m/s²');
  expect(() => parse(['change', 'route', 'r1', '--push', 'Infinity'])).toThrow('m/s²');
  expect(() => parse(['change', 'route', 'r1', '--duration', '-5'])).toThrow('seconds');
  expect(() => parse(['change', 'route', 'r1', '--eye-height', '-1'])).toThrow('metres');
  expect(() => parse(['change', 'ground', '0', '0', '0', '0', '0', '0', '1', '--scale-m', '0'])).toThrow('metres');
});

it('writes sight atomically, full design recipes, and validated routes through ask.visit without ask.saving', async () => {
  const store = new UniverseChanges({ seed: 17 });
  store.clock = () => 30n;
  const { plug, change } = savingFor(store, plugs);
  const cards = plugs.map(card => card.id === 'saving' ? { ...card, gives: plug.gives } : card);
  const take = facesFor(cards, { seed: 17, how: NONE })(plug);
  const visit = {
    camera: () => defaultCamera(320, 240), look() {}, setMoment() {}, go: async () => succeeded(undefined),
    change: async (where: string, field: string, val: string | number | boolean) =>
      change(where === bodyKey ? body : { galaxy: HOME }, field, val),
  };
  const ask = (args: string[], flags: Record<string, string> = {}): SavingRequest => ({
    args, flags, seed: 17, how: NONE, moment: 30n, address: galaxyKey, take, visit,
  });
  const changeCard = verbNamed('change')!.card;
  const changesCard = verbNamed('changes')!.card;

  value(await changeCard.answer(ask(['sight', 'light-stopped'], {
    stopped: '30', 'stopped-cell': '2,-1,3', 'stopped-offset': '10,20,30',
  })));
  expect(store.folded().changes).toHaveLength(1);
  expect(value(sightInStore(store, HOME))).toEqual({
    mode: 'light-stopped', stoppedAt: { moment: 30n, place: { cell: [2, -1, 3], offset: [10, 20, 30] } },
  });
  expect(store.undo()).toBe(true);
  expect(store.folded().changes).toEqual([]);
  expect(store.redo()).toBe(true);
  value(await changeCard.answer(ask(['sight', 'everywhere'])));
  expect(store.folded().changes).toHaveLength(1);
  expect(value(sightInStore(store, HOME))).toEqual({ mode: 'everywhere' });

  const badAddr = await changeCard.answer(ask(['sight', 'light-running'], { address: 'not-a-place' }));
  expect(badAddr).toMatchObject({ ok: false, error: { kind: 'usage' } });

  const badBurn = await changeCard.answer(ask(['route', 'badburn'], { to: bodyKey, mode: 'burn' }));
  expect(badBurn).toMatchObject({ ok: false, error: { kind: 'outside-law', law: '@saving.route' } });
  expect(value(routesInStore(store))).toEqual([]);

  const badRecipe = await changeCard.answer(ask(['design', 'badrec'], {
    'design-base': 'building:alpine-loft', label: 'Bad', recipe: JSON.stringify({ lent: 'not-an-array' }),
  }));
  expect(badRecipe).toMatchObject({ ok: false, error: { kind: 'usage' } });

  value(await changeCard.answer(ask(['design', 'fullrec'], {
    address: bodyKey, 'design-base': 'building:alpine-loft', label: 'Full Loft',
    recipe: JSON.stringify({
      blended: { with: 'building:cabin', share: 0.4 },
      lent: [{ slot: 'roof', from: 'building:cabin', fromSlot: 'roof' }],
      numbers: { width: 9.5, tint: [0.2, 0.3, 0.4] },
      choices: { style: 'stone' },
    }),
  })));
  const savedDesign = value(designsInStore(store, bodyKey))[0]!;
  expect(savedDesign.recipe).toEqual({
    v: RECIPE_VERSION,
    base: 'building:alpine-loft',
    blended: { with: 'building:cabin', share: 0.4 },
    lent: [{ slot: 'roof', from: 'building:cabin', fromSlot: 'roof' }],
    numbers: { width: 9.5, tint: [0.2, 0.3, 0.4] },
    choices: { style: 'stone' },
  });

  const link = saveHash(buildSave({ changes: store, moment: 30n }));
  const preview = value(await changesCard.answer({ args: ['open', link], flags: {}, seed: 17, how: NONE, moment: 30n, address: galaxyKey, take })) as { preview: boolean; changes: unknown[] };
  expect(preview.preview).toBe(true);
  expect(preview.changes.length).toBeGreaterThan(0);

  const otherStore = new UniverseChanges({ seed: 17 });
  const moved = vi.fn();
  const opened = await changeVerb({ changes: otherStore, moved, undo: () => otherStore.undo(), redo: () => otherStore.redo() }, 'changes', ['open', link]) as { looking: string | null; refused: unknown[] };
  expect(opened.looking).toBe('Save');
  expect(opened.refused).toEqual([]);
  expect(moved).toHaveBeenCalledOnce();
  expect(value(designsInStore(otherStore, bodyKey))[0]!.name).toBe('Full Loft');
  await expect(changeVerb({ changes: new UniverseChanges({ seed: 99 }), moved() {}, undo: () => false, redo: () => false }, 'changes', ['open', link])).rejects.toThrow('another universe');
});

it('reports live ground surface height in changes why and marks ground-addressed records in ChangeMarks', async () => {
  const store = new UniverseChanges({ seed: 19 });
  store.clock = () => 40n;
  const tileAddr = { ...body, ground: { face: 0, level: 1, i: 0, j: 0 } };
  value(applyGroundEdit(store, tileAddr, [{ x: 10, y: 10, deltaM: 8.5 }]));
  value(saveRoute(store, { id: 'g-route', from: { ...body, ground: { face: 1, level: 1, i: 0, j: 0 } }, to: galaxyKey, mode: 'coast', departMoment: 40n }));

  const crustPlug: Plug = {
    id: 'why-crust', name: 'Why crust', ticket: 'test',
    gives: { crust: { open: async () => ({ of: async () => succeeded({
      at: () => succeeded({ heatWm2: 0.02, plateAgeGyr: 3.5, plateKind: 'craton', crustThicknessKm: 30 }),
      surface: { land: { seed: 543, gravity: 1.6, oldestGyr: 3.5 }, radiusM: 1737e3, weathering: EARTH },
    } as unknown as Crust) }) } },
  };
  const mineralsPlug: Plug = {
    id: 'why-minerals', name: 'Why minerals', ticket: 'test',
    gives: { minerals: { open: async () => ({ of: async () => succeeded({
      at: () => succeeded({ rockId: 'basalt', minerals: { augite: 1 }, formation: { crustAgeGyr: 2 }, matter: { coatShare: 0.1 } }),
    } as unknown as Minerals) }) } },
  };
  const { plug } = savingFor(store, [saving, planet, crustPlug, mineralsPlug]);
  const take = facesFor([plug, planet, crustPlug, mineralsPlug], { seed: 19, how: NONE })(plug);
  const changesCard = verbNamed('changes')!.card;
  const why = value(await changesCard.answer({
    args: ['why', addressKey(tileAddr)], flags: {}, seed: 19, how: NONE, moment: 40n, address: addressKey(tileAddr), take,
  })) as { reasons: { kind: string; heightM?: number; says: string }[] };
  expect(why.reasons[0]).toMatchObject({ kind: 'ground', heightM: expect.any(Number) });
  expect(why.reasons[0]!.says).toContain('surface height');

  const marks = new ChangeMarks();
  const drawn = marks.update(store, galaxyKey, 'gal', () => HOME, {
    star, frameId: 'sys', knownFrameIds: ['sys'], scene: null,
    balls: () => [{ id: 'A1', position: [1, 2, 3], radiusM: 1000 } as never],
  });
  expect(drawn.filter(m => m.scope === 'ground')).toHaveLength(2);
});

it('reports ground tile metre stats cleanly without stale not-in-yet notes and keeps sight in BareChanges view', async () => {
  const store = new UniverseChanges({ seed: 5 });
  const tile = makeGroundTile({ ...body, ground: { face: 0, level: 2, i: 1, j: 1 } }, [{ x: 2, y: 3, deltaM: -1.5 }, { x: 4, y: 5, deltaM: 4.25 }]);
  store.setGroundTile(tile);
  const reply = await changeVerb({ changes: store, moved() {}, undo: () => store.undo(), redo: () => store.redo() }, 'changes', []) as {
    changes: Record<string, unknown>[];
  };
  expect(reply.changes[0]).toMatchObject({ field: 'ground.tile', editedPoints: 2, minDeltaM: -1.5, maxDeltaM: 4.25, scaleM: 0.001 });
  expect(reply.changes[0]!.note).toBeUndefined();

  const session = {
    address: keyOf(HOME), camera: defaultCamera(320, 240), obs: {}, clock: new UniverseClock(),
    saveOf: () => 0, changesMoved() {}, markDirty() {}, openAddress: async () => succeeded(undefined),
  } as unknown as BareSession;
  const kept = new BareChanges(session, 5);
  const stopped = { mode: 'light-stopped' as const, stoppedAt: { moment: 77n, place: { cell: [3, 4, 5] as [number, number, number], offset: [1, 2, 3] as [number, number, number] } } };
  value(kept.setSight(stopped));
  value(kept.saveRoute({ id: 'hop', from: { galaxy: HOME }, to: bodyKey, mode: 'coast', departMoment: 10n }));
  value(kept.saveDesign({ id: 'my-loft', name: 'Quiet Loft', address: { galaxy: HOME }, recipe: { v: RECIPE_VERSION, base: 'building:alpine-loft', lent: [], numbers: {}, choices: {} } }));
  const link = kept.shareLink();
  const other = new BareChanges(session, 5);
  value(await other.open(link));
  expect(value(other.sight())).toEqual(stopped);
  expect(value(other.routes())).toHaveLength(1);
  expect(value(other.designs())).toHaveLength(1);
});
