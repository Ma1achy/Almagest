import { describe, expect, it } from 'vitest';
import { ACTIONS, SLOTS, groupOf, slot } from '../../../../src/ui/controls/actions';
import { DEFAULTS, FIXED } from '../../../../src/ui/controls/defaults';
import { DEVICES, binding, deviceOf, kept, text, unfit } from '../../../../src/ui/controls/inputs';
import { Profile, load, save } from '../../../../src/ui/controls/profile';

const b = (t: string) => binding(t)!;
describe('defaults', () => {
  it('name real slots, fit them, are free in the browser and never clash', () => {
    for (const table of [DEFAULTS, FIXED]) for (const id of Object.keys(table)) expect(slot(id), id).toBeDefined();
    for (const s of SLOTS) expect(DEFAULTS[s.id] ?? {}, s.id).toBeTypeOf('object');
    const bad: string[] = [];
    for (const set of [undefined, 'left', 'right'] as const) {
      const p = new Profile(); p.useSet(set);
      for (const s of SLOTS) for (const x of p.all(s.id)) {
        if (unfit(s, x.input)) bad.push(`${s.id} ${text(x)} unfit`);
        if (kept(x) && !FIXED[s.id]?.includes(text(x))) bad.push(`${s.id} ${text(x)} kept`);
        for (const c of p.clashes(s.id, x)) if (s.id < c.slot.id) bad.push(`${s.id} and ${c.slot.id} on ${text(x)}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('one hand reaches everything that matters, and its set is kept', () => {
    const KEYS = { left: /^(Digit[1-5]|Key[QWERTASDFGZXCVB]|Space|Shift|Backquote|Mod|Escape)$/, right: /^(Digit[67890]|Key[YUIOPHJKLNM]|Space|Shift|Mod|Enter|Backspace|Backslash|Quote|Semicolon|Slash|Comma|Period|Minus|Equal|Bracket(Left|Right)|Arrow.*|Page.*|Delete)$/ }, PAD = { left: /^pad:(ls|4|6|8|9|10|12|13|14|15)$/, right: /^pad:(rs|0|1|2|3|5|7|9|11)$/ };
    for (const set of ['left', 'right'] as const) {
      const p = new Profile(); p.useSet(set); const near = (id: string, d: 'keys' | 'pad') => p.all(id).some(x => deviceOf(x.input) === d && [x.input, ...x.mod ? [x.mod] : []].every(i => (d === 'keys' ? KEYS : PAD)[set].test(i)));
      // Esc, which always goes back, is for the left hand; the right one goes back with the arrows.
      for (const id of ['move:left', 'move:right', 'move:up', 'move:down', 'rise:-', 'rise:+', 'roll:-', 'roll:+', 'fast', 'up', 'down', 'left', 'right', 'accept', 'orbit', 'fly', 'time', 'light', 'make', 'camera', 'settings', 'shutter', 'places', 'find', 'look', 'measure', 'map', 'keys', 'undo', 'stop', 'hide']) expect(near(id, 'keys'), `${set} ${id}`).toBe(true);
      for (const id of ['move:whole', 'turn:whole', 'rise:-', 'rise:+', 'up', 'down', 'left', 'right', 'accept', 'back', 'shutter', 'keys', 'settings', 'stop', 'hide']) expect(near(id, 'pad'), `${set} pad ${id}`).toBe(true);
      expect(Profile.read(p.file()).profile.set).toBe(set); p.resetAll(); expect(p.set).toBeUndefined();
    }
  });
  it('every action has a heading', () => { for (const a of ACTIONS) expect(groupOf(a), a.id).toBeGreaterThanOrEqual(0); });
});
describe('changing', () => {
  it('shows who has a key, and trades', () => {
    const p = new Profile(); expect(p.clashes('find', b('KeyI')).map(c => c.slot.id)).toEqual(['look']);
    expect(p.swap('find', b('KeyI'), 0, true)).toMatchObject([{ got: 'Shift&KeyF' }]); expect(p.list('find', 'keys')).toEqual(['Shift&KeyF']);
    p.swap('find', b('KeyI')); expect(p.list('find', 'keys')).toEqual(['KeyI']); expect(p.list('look', 'keys')).toEqual(['Shift&KeyF']);
  });
  it('leaves the other without one when the old one does not fit it', () => {
    const p = new Profile(); p.clear('find', 'keys');
    const got = p.swap('find', b('KeyI')); expect(got).toHaveLength(1); expect(got[0]!.got).toBeUndefined(); expect(p.list('look', 'keys')).toEqual([]);
  });
  it('sees a clash only where both work, and with the same key held', () => {
    const p = new Profile(); expect(p.clashes('rise:+', b('BracketLeft')).map(c => c.slot.id)).toEqual(['wave:-']); expect(p.clashes('tabBack', b('KeyR'))).toEqual([]); expect(p.clashes('level', b('Shift&KeyC'))).toEqual([]);
    expect(p.clashes('roll:+', b('pad:rs+x')).map(c => c.slot.id)).toEqual(['turn:whole']);
  });
  it('refuses what the browser keeps, what cannot fit, and what must always work, with a reason', () => {
    const p = new Profile();
    for (const [id, t] of [['find', 'Escape'], ['find', 'Tab'], ['find', 'F5'], ['find', 'Mod&KeyW'], ['fast', 'Mod'], ['fast', 'wheel:up'], ['find', 'pad:ls'], ['turn:whole', 'pad:0'], ['move:whole', 'mouse:move'], ['erase', 'Enter'], ['find', 'ArrowUp'], ['shutter', 'pad:9'], ['find', 'pad:16']] as const) expect(p.refuse(id, b(t)), `${id} ${t}`).toMatch(/\.$/);
    expect(p.refuse('find', b('KeyI'))).toBeUndefined(); expect(p.refuse('undo', b('Mod&KeyY'))).toBeUndefined();
  });
  it('never keeps a clash, whatever is pressed', () => {
    const p = new Profile(), keys = ['KeyA', 'KeyW', 'Space', 'Shift', 'Shift&KeyC', 'pad:0', 'pad:rs', 'pad:4&pad:0', 'wheel:up', 'KeyQ', 'Slash', 'pad:ls+x', 'mouse:drag0', 'pad:7']; let n = 7;
    for (let i = 0; i < 3000; i++) {
      n = (n * 48271) % 2147483647; const s = SLOTS[n % SLOTS.length]!, k = b(keys[(n >> 8) % keys.length]!), place = (n >> 16) % 2;
      if (i % 11 === 10) p.reset(s.id); else if (i % 7 === 6) p.clear(s.id, deviceOf(k.input), place); else if (!p.refuse(s.id, k)) p.swap(s.id, k, place);
    }
    for (const s of SLOTS) for (const x of p.all(s.id)) expect(p.clashes(s.id, x).map(c => c.slot.id), `${s.id} ${text(x)}`).toEqual([]);
    for (const s of SLOTS) for (const d of DEVICES) expect(p.list(s.id, d).length).toBeLessThanOrEqual(2);
  });
  it('clears one, resets one, resets all', () => {
    const p = new Profile(); p.bind('find', b('Digit9'), 1); expect(p.list('find', 'keys')).toEqual(['Shift&KeyF', 'Digit9']);
    p.clear('find', 'keys', 0); expect(p.list('find', 'keys')).toEqual(['Digit9']); p.reset('find'); expect(p.list('find', 'keys')).toEqual(['Shift&KeyF']); expect(p.touched).toBe(false);
    p.swap('find', b('KeyI')); p.reset('look'); expect(p.list('look', 'keys')).toEqual(['KeyI']); expect(p.list('find', 'keys')).toEqual([]);
    p.feel.curve = 3; p.resetAll(); expect(p.file()).toBe(new Profile().file());
  });
});
describe('the file', () => {
  it('gives back what was put in, and is small', () => {
    const p = new Profile(); p.swap('find', b('KeyG')); p.feel.dead = 0.2; p.feel.toggle.fast = true; p.pads['odd pad'] = { buttons: { 0: { b: 3 }, 12: { a: 9, on: -1, off: 1.286 } }, axes: { 0: { a: 0, sign: 1 } } };
    const q = Profile.read(p.file()); expect(q).toMatchObject({ dropped: 0, broken: false }); expect(q.profile.file()).toBe(p.file()); expect(p.file().length).toBeLessThan(1500);
  });
  it('never throws, and falls back', () => {
    const ok = '{"almagest":"controls","version":1,';
    for (const t of ['', '{', 'null', '[]', '7', '{"almagest":"controls"}', '{"almagest":"controls","version":2}', 'x'.repeat(70000), ok + '"bindings":7}', ok + '"bindings":{"find":{"keys":["KeyI"]}}}', ok + '"bindings":{"find":{"keys":[7,"Nope","A&B&C","Escape"]},"__proto__":{"keys":["KeyA"]},"constructor":{}}}', ok + '"feel":{"dead":"x","curve":99,"toggle":{"find":true,"nope":true}},"pads":{"a":{"buttons":{"99":{"b":1}}}}}']) {
      const { profile } = Profile.read(t); for (const s of SLOTS) for (const x of profile.all(s.id)) expect(profile.clashes(s.id, x)).toEqual([]);
      expect(profile.feel.curve).toBeLessThanOrEqual(3); expect(profile.list('back', 'keys')).toEqual(['Escape']);
    }
    expect(load(() => { throw new Error('shut'); }).note).toMatch(/keeps no settings/); expect(load(() => ({ getItem: () => '{oops', setItem() {} })).profile.touched).toBe(false);
    expect(save(() => ({ getItem: () => null, setItem() { throw new Error('full'); } }), new Profile())).toBe(false);
  });
});
