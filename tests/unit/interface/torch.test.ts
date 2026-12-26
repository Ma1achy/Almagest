/** Night vision, and the flashlight: one key and one gamepad way in, its three settings in the camera, and a link that keeps it. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { WhiteTorch } from '../../../src/engine/light/carried-lamps';
import { DEFAULTS, SETS } from '../../../src/controls/defaults';
import { TORCH, decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../../src/photometric/export';
import { GEAR_TABS } from '../../../src/ui/digicam';
import { png, rig } from './rig';

const at = (scene: string) => { const r = rig(720, 450); r.m.attach(r.engine); r.m.settings.first = false; r.engine.loadScene(scene as never); r.run(1); r.m.wake(); return r; };
const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/torch-${name}.png`, png(r.dots)); } };
it('goes on and off by its action, and remembers how it was set', () => {
  const r = at('wet-world'), e = r.engine; expect(e.torch).toBeNull(); r.m.act('torch'); expect(e.torch).toEqual({ lumens: 1000, degrees: 30, kelvin: 5000 }); expect(r.m.told?.text).toBe('Flashlight on');
  e.lightTorch(true, { degrees: 12 }); r.m.act('torch'); expect(e.torch).toBeNull(); expect(e.session.obs.torch).toBeUndefined(); expect(r.m.told?.text).toBe('Flashlight off'); r.m.act('torch'); expect(e.torch!.degrees).toBe(12);
}, 60000);
it('lights nothing where nothing is near', () => { const r = at('spiral'); r.m.act('torch'); expect(r.engine.torch).toBeNull(); expect(r.m.told?.text).toBe('Nothing near to light'); expect(r.m.camera!.lamp()).toEqual([]); }, 60000);
it('is set in the camera, and shows its settings only while it is on', () => {
  const r = at('wet-world'), e = r.engine, rows = () => r.m.rows().filter(x => x.id.startsWith('torch')), row = (id: string) => rows().find(x => x.id === id)!;
  r.m.open('gear', { tab: GEAR_TABS.findIndex(t => t[0] === 'Camera') }); expect(rows().map(x => [x.name, x.text])).toEqual([['Flashlight', 'Off']]); shot(r, 'off');
  row('torch').run!(); expect(rows().map(x => [x.name, x.text])).toEqual([['Flashlight', 'On'], ['Brightness', '1,000 lm'], ['Width', '30°'], ['Bulb', 'White']]); shot(r, 'on');
  row('torch-lumens').set!(1); row('torch-degrees').set!(0); row('torch-colour').run!(); expect(e.torch).toEqual({ lumens: TORCH.lumens[1], degrees: TORCH.degrees[0], kelvin: 2900 }); row('torch-lumens').step!(1); expect((e.torch as WhiteTorch).lumens).toBe(5000); row('torch-lumens').set!(0); expect((e.torch as WhiteTorch).lumens).toBe(50);
}, 60000);
it('in infrared keeps its wavelength until its bulb is set', () => {
  const r = at('wet-world'), e = r.engine; e.session.setObs({ torch: { watts: 5, um: .85, degrees: 20 } }); r.m.open('gear', { tab: GEAR_TABS.findIndex(t => t[0] === 'Camera') }); const rows = () => r.m.rows().filter(x => x.id.startsWith('torch'));
  expect(rows().map(x => [x.name, x.text])).toEqual([['Flashlight', 'On'], ['Width', '20°'], ['Bulb', 'Infrared']]);
  e.lightTorch(true, { degrees: 12 }); expect(e.torch).toEqual({ watts: 5, um: .85, degrees: 12 }); r.m.act('torch'); r.m.act('torch'); expect(e.torch).toEqual({ watts: 5, um: .85, degrees: 12 });
  rows().find(x => x.id === 'torch-colour')!.run!(); expect(e.torch).toEqual({ lumens: 1000, degrees: 12, kelvin: 5000 });
}, 60000);
for (const act of ['torch', 'night'] as const) it(`stands on keys of its own for both hands and either one: ${act}`, () => {
  for (const [name, set] of [['both', DEFAULTS], ['left', { ...DEFAULTS, ...SETS.left }], ['right', { ...DEFAULTS, ...SETS.right }]] as const) { const own = set[act]!; expect(own.keys?.length, name).toBeGreaterThan(0); expect(own.pad?.length, name).toBeGreaterThan(0);
    for (const [id, b] of Object.entries(set)) if (id !== act && !['several', 'jump', 'erase', 'tabBack', 'tabNext'].includes(id)) { for (const k of own.keys!) expect(b.keys ?? [], `${name} ${id}`).not.toContain(k); for (const k of own.pad!) expect(b.pad ?? [], `${name} ${id}`).not.toContain(k); } }
});
it('goes with a link, held to what can be set', () => {
  const s = at('wet-world').engine.session, link = (torch: unknown) => { const own = { version: 'galaxy-jepa-s0-v4', params: s.params, camera: s.camera, obs: { ...s.obs, torch } }; return decodeStateFromHash(encodeStateToHash({ ...snapshotViewportState(own as never, null).scene, ...own } as never))!.obs.torch; };
  expect(link({ lumens: 800, degrees: 20, kelvin: 5000 })).toEqual({ lumens: 800, degrees: 20, kelvin: 5000 }); expect(link({ lumens: 1e9, degrees: -4, kelvin: 5000, more: 1 })).toEqual({ lumens: 5000, degrees: 8, kelvin: 5000 }); expect(link({ lumens: 'x' })).toBeUndefined();
  const far = { watts: 5, um: .85, degrees: 20 }; expect(link(far)).toEqual(far); expect(link({ ...far, watts: 1e9, um: 12 })).toEqual({ watts: 50, um: 1.7, degrees: 20 }); expect(link({ um: .85 })).toBeUndefined();
}, 60000);
it('sees by night anywhere, by its action and by its rows', () => {
  for (const scene of ['wet-world', 'spiral']) {
    const r = at(scene), e = r.engine, rows = () => { r.m.open('colours'); return r.m.rows(); }, names = () => rows().map(x => x.name), row = (n: string) => rows().find(x => x.name === n)!;
    expect(names()).toContain('Night vision'); expect(names()).not.toContain('Seen with'); r.m.act('night'); expect(e.session.obs.sense).toBe('night'); expect(r.m.told?.text).toBe('Night vision on');
    expect(names()).toEqual(expect.arrayContaining(['Night vision', 'Seen with', 'Phosphor'])); for (const n of ['See by', 'Key on the picture', 'Infrared lamp']) expect(names()).not.toContain(n); shot(r, `night-${scene}`);
    e.control('nightWhite')!.write!('white'); expect(e.session.obs.night).toEqual({ kind: 'goggles', white: true }); e.control('nightKind')!.write!('camcorder'); expect(names()).not.toContain('Phosphor'); e.control('nightKind')!.write!('goggles'); e.control('nightWhite')!.write!('green'); expect(e.session.obs.night).toEqual({ kind: 'goggles' });
    void row; r.m.act('night'); expect(e.session.obs.sense).toBeUndefined();
  }
}, 120000);
it('keeps night vision in a link', () => {
  const s = at('wet-world').engine.session, link = (night: unknown) => { const own = { version: 'galaxy-jepa-s0-v4', params: s.params, camera: s.camera, obs: { ...s.obs, sense: 'night', night } }; const o = decodeStateFromHash(encodeStateToHash({ ...snapshotViewportState(own as never, null).scene, ...own } as never))!.obs; return [o.sense, o.night]; };
  expect(link({ kind: 'camcorder' })).toEqual(['night', { kind: 'camcorder' }]); expect(link({ kind: 'goggles', white: true, more: 1 })).toEqual(['night', { kind: 'goggles', white: true }]); expect(link({ kind: 'x' })).toEqual(['night', undefined]);
}, 60000);
