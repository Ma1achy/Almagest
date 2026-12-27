import { expect, it } from 'vitest';
import { rig } from './rig';

function edited() {
  const r = rig(720, 450); r.m.attach(r.engine); r.m.act('make');
  const c = r.engine.controls.filter(x => x.scope === 'params' && x.range && !x.options && x.write && x.read && typeof x.read() === 'number' && !(x.lockedWhen?.() ?? false) && (x.visibleWhen?.() ?? true)).slice(0, 2), was = c.map(x => x.read!()), is = c.map(x => x.read!() === x.range![0] ? x.range![1] : x.range![0]);
  r.engine.history.edit(() => c.forEach((x, i) => x.write!(is[i]!))); r.engine.changed(); r.m.touch(); r.m.tab(0, 1);
  return { ...r, c, was, is: c.map(x => x.read!()) };
}
it('counts the changes on their tab and switches each off and on', () => {
  const { m, c, was, is, press } = edited(); expect(m.tabs()[1]).toBe('Changes 2');
  press('box-was-' + c[0]!.id); expect(c[0]!.read!()).toBe(was[0]); expect(c[1]!.read!()).toBe(is[1]); expect(m.tabs()[1]).toBe('Changes 1');
  expect(m.rows().find(r => r.id === 'was-' + c[0]!.id)).toMatchObject({ chosen: false, does: 'On' });
  press('box-was-' + c[0]!.id); expect(c[0]!.read!()).toBe(is[0]); expect(m.tabs()[1]).toBe('Changes 2');
});
it('undoes all changes as one step', () => {
  const { m, c, was, is, engine } = edited(); m.runRow(m.rows().find(r => r.id === 'undo-all')!);
  expect(c.map(x => x.read!())).toEqual(was); expect(m.rows()).toEqual([]); expect(m.tabs()[1]).toBe('Changes');
  engine.history.undo(); expect(c.map(x => x.read!())).toEqual(is);
});
it('undoes all changes that a hand made as one step of the store, and takes that back', () => {
  const { m, c, was, is, engine, session } = edited(); engine.history.undo(); c.forEach((x, i) => m.edits.write(x, is[i]!, false)); m.touch();
  expect(session.changes.size).toBeGreaterThan(0);
  m.runRow(m.rows().find(r => r.id === 'undo-all')!);
  expect(c.map(x => x.read!())).toEqual(was); expect(session.changes.size).toBe(0);
  engine.history.undo(); expect(c.map(x => x.read!())).toEqual(is); expect(session.changes.size).toBeGreaterThan(0);
});
it('forgets what was switched off when another galaxy comes', () => {
  const { m, c, press, engine } = edited(); press('box-was-' + c[0]!.id); engine.setSeed(engine.session.params.seed + 1); m.touch();
  expect(m.rows().every(r => r.chosen !== false)).toBe(true);
});
it('tells more of a world only from its record, and closes again', () => {
  const { m, engine, draw } = rig(720, 450); m.attach(engine); engine.loadScene('two-suns'); m.wake(); m.mode = 'orbit'; m.act('look');
  const more = engine.further(); expect(more.length).toBeGreaterThan(0); expect(more.join('|')).not.toMatch(/NaN|undefined|Infinity/);
  expect(m.duty().set[0]).toBe('More'); m.press('set'); expect(m.further).toBe(true); expect(m.duty().set[0]).toBe('Less'); draw();
  m.press('set'); expect(m.further).toBe(false); m.esc(); expect(m.looking).toBe(false);
});
