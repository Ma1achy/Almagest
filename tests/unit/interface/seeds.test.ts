/** Edit, New seeds: five galaxies of the same kind, one of them in the scene, what was changed laid over it. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/seeds-${name}.png`, png(r.dots)); } };
function begun(scene = 'barred') { const r = rig(720, 450, scene); r.m.attach(r.engine); r.run(5); r.m.settings.first = false; r.m.wake(); r.m.ring = false; r.m.open('edit'); return r; }
const strip = (r: ReturnType<typeof rig>) => { r.m.tab(0, 2); r.m.press('down'); }, plain = (r: ReturnType<typeof rig>) => JSON.stringify(Object.entries(r.session.params).filter(x => x[1] !== undefined).sort((a, b) => a[0] < b[0] ? -1 : 1));
it('shows five, puts the chosen one into the scene, and one Undo leads back however many were looked at', () => {
  const r = begun(), was = plain(r), seed = r.session.params.seed; strip(r); expect(r.draw().zones.filter(z => /^seed-\d$/.test(z.id))).toHaveLength(5); expect(r.m.rows()).toEqual([]); expect(plain(r)).toBe(was);
  expect(['right', 'down'].map(k => r.m.duty()[k as 'right'][0])).toEqual(['Choose', 'Five more']); expect(r.m.duty().set[0]).toBe('');
  r.m.press('right'); r.m.press('right'); r.m.press('right'); expect(r.session.params.seed).not.toBe(seed); expect(r.m.rows()).toEqual([]); expect(r.m.duty().set[0]).toBe('Take'); shot(r, 'chosen');
  r.engine.history.undo(); r.m.touch(); expect(r.session.params.seed).toBe(seed); expect(plain(r)).toBe(was); expect(r.engine.changes()).toEqual([]);
});
it('gives the same galaxy for the same seed, and others with Five more', () => {
  const a = begun(), b = begun(); expect(a.engine.kin(7)).toEqual(b.engine.kin(7)); expect(new Set(a.engine.kin(7).map(x => x.seed)).size).toBe(5);
  strip(a); a.m.press('right'); const first = a.session.params.seed; a.m.press('down'); expect(a.session.params.seed).not.toBe(first); expect(a.draw().zones.filter(z => /^seed-\d$/.test(z.id) && z.on)).toHaveLength(1);
});
it('keeps what was changed, and only that counts as changed', () => {
  const r = begun(), row = () => r.m.rows().find(x => x.id === 'gasFraction')!; row().type!('0.45'); r.m.touch(); expect(r.engine.changes().map(x => x.control.id)).toEqual(['gasFraction']);
  strip(r); r.m.press('right'); r.m.press('right'); expect(r.m.rows().map(x => [x.name, x.text, x.was!.text])).toEqual([['Gas', '45 %', '6 %']]); shot(r, 'kept'); expect(r.session.params.gasFraction).toBeCloseTo(.45, 6); expect(r.engine.changes().map(x => x.control.id)).toEqual(['gasFraction']);
  // Every value of the page is still one.
  const page = r.m.page!; page.tab = 0; for (const more of [false, true]) { page.more = more; r.m.touch(); for (let s = 0; s < Math.max(1, r.m.subs().length); s++) { page.sub = s; r.m.touch(); for (const x of r.m.rows()) { expect(x.name + ' ' + (x.text ?? ''), x.id).not.toMatch(/NaN|undefined|null/); if (x.share !== undefined) expect(x.text, x.id).toBeTruthy(); } } } page.more = false; page.sub = 0; page.tab = 2; page.row = 0; r.m.touch();
  r.m.press('set'); expect(r.m.page).toBeNull(); expect(r.m.told?.text).toBe(r.engine.name()); r.engine.history.undo(); r.m.touch(); expect(r.engine.changes().map(x => x.control.id)).toEqual(['gasFraction']);
});
it('rolls everything again: single galaxies of every form, never two at once or a lens', () => {
  const r = begun(), all = [1, 2, 3, 4, 5, 6, 7, 8].flatMap(n => r.engine.kin(n * 911)); expect(all).toHaveLength(40); for (const x of all) { expect(!!x.params.mergerActive).toBe(false); expect(x.params.companions ?? 0).toBe(0); }
  expect(all.some(x => x.params.bar > .3)).toBe(true); expect(all.some(x => x.params.bar < .05)).toBe(true); expect(all.some(x => x.params.arms > 0)).toBe(true);
});
it('goes up to the tabs again and by a click straight to one', () => {
  const r = begun(); strip(r); r.m.press('up'); expect(r.m.page!.row).toBe(-1); r.press('seed-3'); expect(r.draw().zones.find(z => z.id === 'seed-3')!.on).toBe(true); shot(r, 'click');
  const phone = rig(234, 506, 'barred'); phone.m.attach(phone.engine); phone.m.wake(); phone.m.open('edit'); strip(phone); phone.m.press('right'); shot(phone, 'phone');
});
