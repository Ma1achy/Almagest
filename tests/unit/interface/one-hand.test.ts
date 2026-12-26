import { expect, it } from 'vitest';
import { rig } from './rig';

const begun = () => { const r = rig(); r.m.attach(r.engine); r.run(1); r.m.settings.first = false; r.m.wake(); r.m.open('settings', { tab: 0 }); return r; }, row = (r: ReturnType<typeof rig>, id: string) => { r.m.touch(); return r.m.rows().find(x => x.id === id); };
it('puts all keys within reach of one hand, and flies with them', () => {
  const r = begun(); expect(row(r, 'one-hand')!.text).toBe('Both'); row(r, 'one-hand')!.run!(); expect(row(r, 'one-hand')!.text).toBe('Left only'); expect([...r.kept.values()].some(v => /"set": ?"left"/.test(v))).toBe(true);
  row(r, 'one-hand')!.run!(); expect(row(r, 'one-hand')!.text).toBe('Right only'); r.m.closePage(); r.hold('Digit7'); expect(r.engine.mode).toBe('fly'); r.hold('Digit6'); expect(r.engine.mode).toBe('orbit');
  r.m.open('settings', { tab: 0 }); row(r, 'reset-all')!.run!(); expect(row(r, 'one-hand')!.text).toBe('Both');
});
it('shakes a gamepad only when that is asked for', () => {
  const r = begun(), shaken: number[] = []; r.m.out.shake = s => { shaken.push(s); }; r.m.hands.use('pad'); r.m.sound('no'); expect(shaken).toEqual([]);
  r.m.feel({ rumble: true }); r.m.sound('no'); r.m.sound('shutter'); r.m.sound('ok'); expect(shaken).toEqual([.4, .6]); r.m.hands.use('keys'); r.m.sound('no'); expect(shaken).toHaveLength(2);
});
