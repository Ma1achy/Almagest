/** What goes away by itself, and when: each line of Settings, Video, Hiding has its own time. */
import { expect, it } from 'vitest';
import { rig } from './rig';

const begun = (hiding: number[]) => { const r = rig(720, 450); r.m.attach(r.engine); r.m.settings.first = false; r.m.settings.hiding = hiding; r.m.wake(); r.m.stirred(); return r; };
it('hides the words and the arrows each after its own time, or never', () => {
  const at = (hiding: number[], s: number) => { const { m, clock } = begun(hiding); clock.now += s * 1000; m.tick(); return [m.quiet, m.awake]; };
  expect(at([1, 1, 0, 0, 0], 5)).toEqual([false, true]); expect(at([1, 1, 0, 0, 0], 7)).toEqual([true, true]); expect(at([1, 1, 0, 0, 0], 11)[1]).toBe(false);
  expect(at([1, 0, 1, 0, 0], 5)).toEqual([true, true]); expect(at([1, 4, 1, 0, 0], 15)).toEqual([false, true]); expect(at([0, 0, 0, 0, 0], 1000)).toEqual([false, true]); expect(at([2, 4, 3, 0, 0], 3)[1]).toBe(false);
});
it('leaves the small icon, or takes it away too, and any key brings all of it back', () => {
  const lit = (hiding: number[]) => { const r = begun(hiding); r.m.rest(); r.draw(); const n = r.dots.data.filter(v => v).length; r.m.act('fly'); return [n > 0, r.m.awake]; };
  expect(lit([1, 1, 0, 0, 0])).toEqual([true, true]); expect(lit([1, 1, 0, 1, 0])).toEqual([false, true]); expect(lit([2, 1, 0, 0, 0])).toEqual([false, true]);
});
it('is chosen line by line, and kept', () => {
  const { m, kept } = begun([1, 1, 0, 0, 0]); m.open('settings', { tab: 1 }); const line = (k: number) => m.rows().find(r => r.id === 'hiding-' + k)!;
  line(1).step!(1); expect(line(1).text).toBe('10 s'); expect(JSON.parse(kept.get('almagest.settings')!).hiding).toEqual([1, 2, 0, 0, 0]); line(0).step!(-1); expect(line(0).text).toBe('Always'); expect(line(1).held).toBe(true); expect(line(4).held).toBeUndefined();
});
