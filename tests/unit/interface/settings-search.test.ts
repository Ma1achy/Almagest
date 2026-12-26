import { expect, it } from 'vitest';
import { fieldKey } from '../../../src/ui/field-keys';
import { rig } from './rig';

const begun = () => { const r = rig(720, 450); r.m.attach(r.engine); r.m.settings.first = false; r.m.wake(); r.m.ring = false; r.m.open('settings', { tab: 1 }); return r; };
it('has a search of its own, over every tab, what a key does and the values of the camera', () => {
  const r = begun(), field = r.draw().zones.find(z => z.id === 'settings-field')!; expect(field.field!.text).toBe(''); const plain = r.m.rows().map(x => x.id);
  r.m.typed('volume'); let rows = r.m.rows(); expect(rows[0]).toMatchObject({ head: true, name: 'Audio' }); expect(rows.some(x => x.id === 'volume')).toBe(true); expect(rows.every(x => x.head || /volume/i.test(x.name))).toBe(true);
  r.m.typed('expsoure'); rows = r.m.rows(); expect(rows.filter(x => x.head).map(x => x.name)).toContain('Camera'); expect(rows.some(x => x.id === 'program' || x.id === 'displayGainMult')).toBe(true);
  r.m.typed('hide'); expect(r.m.rows().some(x => x.id === 'do-hide')).toBe(true); expect(r.draw().zones.find(z => z.id === 'settings-field')!.field!.text).toBe('hide');
  r.m.typed('resolution'); const res = r.m.rows().find(x => x.id === 'resolution')!; expect(res.group).toBe('Video'); r.m.page!.row = r.m.rows().indexOf(res); const before = r.m.settings.dots; r.m.runRow(); expect(r.m.settings.dots).not.toBe(before); expect(r.m.page?.id).toBe('settings');
  r.m.typed(''); expect(r.m.rows().map(x => x.id)).toEqual(plain);
  // Each line once, though it stands under two tabs.
  r.m.typed('e'); const ids = r.m.rows().filter(x => !x.head).map(x => x.id); expect(new Set(ids).size).toBe(ids.length);
});
it('leaves the arrows across to the tabs while the field is empty', () => {
  expect([fieldKey('ArrowLeft', true), fieldKey('ArrowRight', true), fieldKey('ArrowLeft', false), fieldKey('ArrowUp', false), fieldKey('Enter', false), fieldKey('KeyA', true)]).toEqual(['left', 'right', undefined, 'up', 'accept', undefined]);
});
