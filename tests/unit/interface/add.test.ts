/** Edit, Add: a body more in the system one is in. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { bodyOf } from '../../../src/universe/systems/record';
import { AMBER, GREEN } from '../../../src/ui/screen';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/add-${name}.png`, png(r.dots)); } };
function begun(scene = 'system:1719', far = true) {
  const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene(scene); r.run(5); r.m.settings.first = false; r.m.wake(); r.m.ring = false;
  // From above, where all the ways are in the picture.
  if (far) { r.m.act('map'); r.run(20); r.engine.toStep(1); r.run(20); r.engine.mapped = false; r.m.mode = 'orbit'; r.m.wake(); }
  r.m.open('edit'); r.m.tab(0, 1); r.m.page!.row = 0; r.m.touch(); return r;
}
const has = (r: ReturnType<typeof rig>, c: number) => r.dots.data.includes(c), count = (r: ReturnType<typeof rig>) => r.engine.record!.bodies.length;
it('has the six kinds, and says what each arrow does', () => {
  const r = begun(); expect(r.m.tabs()).toEqual(['Values', 'Add', 'Changes']); expect(r.m.rows().map(x => x.name)).toEqual(['Planet', 'Moon', 'Double planet', 'Ring', 'Belt', 'Second star']);
  const d = r.m.duty(); expect([d.left[0], d.right[0], d.set[0]]).toEqual(['Nearer', 'Farther', 'Place']); expect(r.engine.edits).toEqual({}); shot(r, 'calm');
  // It begins in the picture, green, with a handle on it.
  expect(r.draw().zones.some(z => z.id === 'add-far')).toBe(true); expect(r.m.changes!.adder.bad).toBe(false);
});
it('is amber where a neighbour is too near, and is put there all the same', () => {
  const r = begun(), n = count(r), adder = r.m.changes!.adder; expect(adder.bad).toBe(false); expect(has(r, AMBER)).toBe(false);
  for (let i = 0; i < 400 && !adder.bad; i++) { r.m.press('left', i > 0); r.m.touch(); } expect(adder.bad).toBe(true); shot(r, 'unstable'); expect(has(r, AMBER)).toBe(true);
  r.m.press('set'); expect(count(r)).toBe(n + 1); expect(r.m.told).toMatchObject({ text: 'Planet added', colour: 'amber' }); r.engine.history.undo(); expect(count(r)).toBe(n);
});
it('puts it there, tells of it in Changes, switches it off and on, and keeps it in a link', () => {
  const r = begun(), n = count(r); r.m.press('set'); expect(count(r)).toBe(n + 1); const id = Object.keys(r.engine.edits).find(k => k[0] === '+')!.slice(1), far = bodyOf(r.engine.record!, id)!.orbit!.a;
  expect(r.m.tabs()[2]).toBe('Changes 1'); r.m.tab(0, 2); r.m.page!.row = 0; r.m.touch(); const line = () => r.m.rows().find(x => x.id === 'added-' + id)!; expect(line()).toMatchObject({ name: 'Planet', chosen: true }); expect(line().text).toMatch(/ AU$/); shot(r, 'changes');
  line().run!(); r.m.touch(); expect(count(r)).toBe(n); expect(r.engine.edits).toEqual({}); expect(line().chosen).toBe(false); line().run!(); r.m.touch(); expect(bodyOf(r.engine.record!, id)!.orbit!.a).toBe(far);
  const v = r.engine.saved(), other = rig(720, 450); other.m.attach(other.engine); expect(other.engine.restore(v)).toBe(true); expect(bodyOf(other.engine.record!, id)!.orbit!.a).toBe(far);
  r.engine.go(id); r.run(40); expect(r.engine.nearest()!.id).toBe(id);
});
it('adds each other kind, and dims what cannot be', () => {
  const r = begun('system:1719', false);
  for (const kind of ['moon', 'twin', 'belt', 'ring', 'star']) { const row = () => r.m.rows().find(x => x.id === 'add-' + kind)!; if (row().held) continue; const was = JSON.stringify(r.engine.record); row().run!(); r.m.touch(); expect(JSON.stringify(r.engine.record), kind).not.toBe(was); r.draw(); }
  expect(r.m.rows().find(x => x.id === 'add-star')!.held).toBe(true); r.run(5); expect(JSON.stringify(r.engine.targets())).not.toMatch(/null,null/);
});
it('leaves the seeds to galaxies, and keeps the seed of a system under More', () => {
  const g = rig(720, 450, 'barred'); g.m.attach(g.engine); g.m.wake(); g.m.open('edit'); expect(g.m.tabs()).toEqual(['Values', 'Changes', 'New seeds']);
  const r = begun(); r.m.tab(0, 0); r.m.page!.more = true; r.m.touch(); expect(r.m.rows().map(x => x.name)).toContain('Seed'); expect(has(r, GREEN)).toBeDefined();
});
