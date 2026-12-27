/** The store as a person meets it: through the interface. */
import { expect, it } from 'vitest';
import { bodyOf } from '../../src/universe/systems/record';
import type { Engine } from '../../src/ui/engine';
import { rig } from './interface/rig';

const planet = (e: Engine) => e.record!.bodies.find(b => b.kind === 'planet')!;
const value = (e: Engine, id: string, field: string) => e.valuesOf(id).find(v => v.path === `${id}.${field}`)!;

it('another universe has another store, and the first has its changes when one comes back', () => {
  const { engine, session } = rig();
  engine.loadScene('system:3');
  const id = planet(engine).id, seeded = planet(engine).name;
  engine.setValue(value(engine, id, 'name'), 'Universe one world');
  session.obs.universeSeed = 777;
  engine.loadScene('system:4'); engine.loadScene('system:3');
  expect(session.changes.seed).toBe(777);
  expect(session.changes.size).toBe(0);
  expect(bodyOf(engine.record!, id)?.name).not.toBe('Universe one world');
  delete session.obs.universeSeed;
  engine.loadScene('system:4'); engine.loadScene('system:3');
  expect(bodyOf(engine.record!, id)!.name).toBe('Universe one world');
  expect(seeded).not.toBe('Universe one world');
});

it('presets, scenes and visits write nothing; a value turned by hand does', () => {
  const { engine, session, m } = rig();
  engine.loadScene('spiral');
  engine.loadScene('elliptical');
  session.applyPreset('spiral');
  engine.loadScene('system:3');
  engine.surprise();
  expect(session.changes.size).toBe(0);
  engine.loadScene('spiral');
  const dust = engine.control('dust')!, was = Number(dust.read!());
  m.engine ??= engine;
  m.edits.write(dust, was / 2, false);
  expect(session.changes.entries().map(e => e.record!.field)).toEqual(['dust']);
});

it('a planet added through the interface is there, has a number of its own, and is taken out as one step', () => {
  const { engine, session, history } = rig();
  engine.loadScene('system:3');
  const n = engine.record!.bodies.length;
  engine.setAll({ '+A9': 'planet', 'A9.orbit.a': 1.2e12 });
  expect(engine.record!.bodies.length).toBe(n + 1);
  const added = engine.record!.bodies.find(b => b.id.includes('#'))!;
  expect(added.orbit!.a).toBe(1.2e12);
  expect(engine.record!.bodies.some(b => b.id === 'A9')).toBe(false);
  engine.setAll({ [`+${added.id}-a`]: 'moon' });
  const moon = engine.record!.bodies.find(b => b.about === added.id)!;
  engine.setValue(value(engine, moon.id, 'name'), 'M');
  engine.setAll({ ['+' + added.id]: undefined });
  expect(session.changes.size).toBe(0);
  expect(engine.record!.bodies.length).toBe(n);
  history.undo();
  expect(bodyOf(engine.record!, moon.id)!.name).toBe('M');
});

it('taking a body away keeps what was changed on it, and it comes back with it', () => {
  const { engine, session } = rig();
  engine.loadScene('system:3');
  const id = planet(engine).id;
  engine.setValue(value(engine, id, 'name'), 'Mine');
  engine.setRaw('-' + id, 1);
  expect(bodyOf(engine.record!, id)).toBeUndefined();
  expect(session.changes.unplaced).toEqual([]);
  engine.setRaw('-' + id, undefined);
  expect(bodyOf(engine.record!, id)!.name).toBe('Mine');
});

it('a name taken back or set to the seed\'s own leaves nothing behind, anywhere', () => {
  const { engine, session, history } = rig();
  engine.loadScene('system:3');
  const id = planet(engine).id, seeded = planet(engine).name;
  engine.setValue(value(engine, id, 'name'), 'Gamma');
  history.undo();
  expect(engine.own.list()).toEqual([]);
  engine.loadScene('system:4'); engine.loadScene('system:3');
  expect(bodyOf(engine.record!, id)!.name).toBe(seeded);
  engine.setValue(value(engine, id, 'name'), 'Gamma');
  engine.setValue(value(engine, id, 'name'), seeded);
  expect(session.changes.size).toBe(0);
});

it('an old picture is looked at over newer changes and writes nothing; keeping it leaves one\'s own where both changed', () => {
  const { engine, session } = rig();
  engine.loadScene('system:3');
  const id = planet(engine).id;
  engine.setValue(value(engine, id, 'name'), 'Old');
  engine.setValue(value(engine, id, 'tilt'), 33);
  const picture = engine.saved();
  engine.setValue(value(engine, id, 'name'), 'New');
  engine.setValue(value(engine, id, 'tilt'), undefined);
  expect(engine.restore(picture)).toBe(true);
  expect(session.changes.looking).not.toBeNull();
  expect(bodyOf(engine.record!, id)!.name).toBe('Old');
  expect(session.changes.folded().changes.map(c => c.value)).toEqual(['New']);
  expect(session.changes.clashes()).toHaveLength(1);
  expect(session.changes.keep()).toBe(1);
  expect(session.changes.folded().changes.map(c => c.field).sort()).toEqual(['name', 'tilt']);
  expect(session.changes.folded().changes.find(c => c.field === 'name')!.value).toBe('New');
  engine.loadScene('system:3');
  expect(bodyOf(engine.record!, id)!.name).toBe('New');
});

it('an old link with a body added under an id the seed may make now gets it a number of its own', () => {
  const { engine, history, session } = rig();
  engine.loadScene('system:3');
  const n = engine.record!.bodies.length, taken = planet(engine).id, hash = engine.saved().hash.split('&at=')[0]!;
  const old = { ...engine.extra(), system: { ...session.starSystem.saved!, edits: { ['+' + taken]: 'planet', [taken + '.name']: 'My own planet' } } };
  expect(history.open(hash + '&at=' + btoa(JSON.stringify(old)))).toBe(true);
  expect(engine.record!.bodies.length).toBe(n + 1);
  expect(bodyOf(engine.record!, taken)!.name).not.toBe('My own planet');
  expect(engine.record!.bodies.some(b => b.name === 'My own planet' && b.id.includes('#'))).toBe(true);
  expect(session.changes.size).toBe(0);
});

it('an added body whose number has many digits is placed where it says', async () => {
  const { makeSystem } = await import('../../src/universe/systems/make'), { applyEdits } = await import('../../src/universe/systems/edit');
  const made = makeSystem({ seed: 11, mass: 1, age: 4.6, metals: 0, stars: 1 });
  for (const n of [1, 64, 900000001]) {
    const { system, unplaced } = applyEdits(made, { [`+A#${n}`]: 'planet', [`+A#${n}-#${n + 1}`]: 'moon', [`+A~#${n + 2}`]: 1.5e11 });
    expect(unplaced).toEqual([]);
    expect(bodyOf(system, `A#${n}`)!.about).toBe('A');
  }
});

it('a drag is one step, from its first value to its last', () => {
  const { engine, history } = rig();
  engine.loadScene('system:3');
  const id = planet(engine).id, v = () => value(engine, id, 'radius'), start = Number(v().value);
  engine.setValue(v(), start * 1.2);
  engine.setValue(v(), start * 1.4, true);
  engine.setValue(v(), start * 1.6, true);
  const end = Number(v().value);
  history.undo();
  expect(Number(v().value)).toBeCloseTo(start, 9);
  history.redo();
  expect(Number(v().value)).toBe(end);
});

it('a step back over a change of scene brings no change back that was taken back', () => {
  const { engine, history, session } = rig();
  engine.loadScene('system:3');
  const id = planet(engine).id, seeded = planet(engine).name;
  engine.setValue(value(engine, id, 'name'), 'Kept');
  engine.loadScene('system:4');
  engine.loadScene('system:3');
  engine.undoEdits();
  history.undo(); history.undo(); history.undo();
  expect(bodyOf(engine.record!, id)?.name ?? seeded).not.toBe('New');
  history.redo(); history.redo(); history.redo();
  expect(session.changes.size).toBe(0);
  expect(bodyOf(engine.record!, id)!.name).toBe(seeded);
});

it('a star a millionth heavier is about a millionth larger, and its worlds about as warm', async () => {
  const { makeSystem } = await import('../../src/universe/systems/make'), { edited } = await import('../../src/universe/systems/edit');
  for (const [mass, age] of [[1, 4.6], [1.2, 6], [1.1, 9], [2, 1], [5, .09]] as const) {
    const made = makeSystem({ seed: 7, mass, age, metals: 0, stars: 1 }), a = bodyOf(made, 'A')!, next = edited(made, { 'A.mass': a.mass * 1.000001 }), b = bodyOf(next, 'A')!;
    expect(b.radius / a.radius).toBeCloseTo(1, 4);
    expect(b.temperature / a.temperature).toBeCloseTo(1, 4);
    for (const p of made.bodies.filter(x => x.kind === 'planet')) expect(bodyOf(next, p.id)!.warmth / p.warmth).toBeCloseTo(1, 4);
  }
});
