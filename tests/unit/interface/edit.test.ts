import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { discPattern } from '../../../src/makers/galaxy/subsystems/disc-pattern';
import { GREEN } from '../../../src/ui/screen';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/edit-${name}.png`, png(r.dots)); } };
function begun(scene: string) { const r = rig(720, 450, scene.startsWith('system') ? 'spiral' : scene); r.m.attach(r.engine); if (scene.startsWith('system')) r.engine.loadScene(scene); r.run(5); r.m.wake(); r.m.ring = false; r.m.open('edit'); return r; }
const num = (t: string) => parseFloat(t.replaceAll(',', ''));
const row = (r: ReturnType<typeof rig>, id: string) => r.m.rows().find(x => x.id === id)!;
it('begins with six causes, and keeps the rest under More', () => {
  const r = begun('barred'); expect(r.m.subs()).toEqual([]); expect(r.m.rows().map(x => x.name)).toEqual(['Mass', 'Gas', 'Bulge', 'Bar', 'Arms', 'Companions', 'More']); expect(r.m.tabs()).toEqual(['Values', 'Changes', 'New seeds']);
  expect(row(r, 'intrinsicLum1e6LsunR').text).toMatch(/^[\d.]+ billion suns$/); expect(row(r, 'bar').text).toBe('92 %'); shot(r, 'open');
  row(r, 'more').run!(); expect(r.m.subs()).toContain('Stars'); expect(r.m.rows().length).toBeGreaterThan(8); r.m.rows().at(-1)!.run!(); expect(r.m.subs()).toEqual([]);
});
it('says what follows from more gas, and takes it back without a trace', () => {
  const r = begun('barred'), gas = row(r, 'gasFraction'), was = parseFloat(gas.text!), mass = row(r, 'intrinsicLum1e6LsunR').text, light = r.session.params.intrinsicLum1e6LsunR; r.m.choose(1); gas.type!('0.45'); r.m.touch();
  expect(row(r, 'gasFraction').text).toBe('45 %'); expect(row(r, 'gasFraction').was!.text).toBe(was + ' %'); expect(r.m.tabs()[1]).toBe('Changes 1');
  const born = row(r, 'result-births'); expect(born.result).toBe(true); expect(parseFloat(born.text!)).toBeGreaterThan(1.2 * parseFloat(born.was!.text)); shot(r, 'gas');
  // What follows is read, never lit.
  r.m.page!.row = 5; r.m.press('down'); expect(r.m.duty().set[0]).toBe('Gas'); r.m.press('down'); expect(r.m.rows()[r.m.page!.row]!.id).toBe('more');
  // The mass is a cause of its own: it stays, and the light of the stars follows.
  expect(row(r, 'intrinsicLum1e6LsunR').was).toBeUndefined(); expect(row(r, 'intrinsicLum1e6LsunR').text).toBe(mass); expect(r.session.params.intrinsicLum1e6LsunR).not.toBe(light);
  r.engine.history.undo(); r.m.touch(); expect(r.session.params.intrinsicLum1e6LsunR).toBe(light); expect(r.m.tabs()[1]).toBe('Changes'); expect(row(r, 'result-births')).toBeUndefined();
});
it('does not count a value that only follows as a change', () => {
  const r = begun('barred'); row(r, 'bulge').type!('0.5'); r.m.touch(); expect(r.engine.changes().map(x => x.control.id)).toEqual(['bulge']); expect(row(r, 'gasFraction').was).toBeUndefined(); r.m.tab(0, 1); r.m.runRow(r.m.rows().find(x => x.id === 'undo-all')!); expect(r.engine.changes()).toEqual([]);
});
it('changes the world one is at: old and new value, warmth and year, and where water would stay', () => {
  const r = begun('system:1720'), id = r.engine.nearest()!.id, at = `value-${id}.orbit.a`; expect(r.m.title()).toBe(r.engine.targets().find(t => t.id === id)!.name); expect(r.m.rows()[0]!.id).toBe(at); expect(r.m.rows().at(-1)!.name).toBe('More'); expect(r.engine.mild(id)).not.toBeNull();
  const old = Number(row(r, at).typed); row(r, at).type!(String(old * 1.5)); r.run(1); r.m.wake(); r.m.touch(); expect(Number(row(r, at).typed)).toBeCloseTo(old * 1.5, 5); expect(row(r, at).was).toBeTruthy(); expect(r.m.tabs()[2]).toBe('Changes 1');
  expect(num(row(r, 'result-warmth').text!)).toBeLessThan(num(row(r, 'result-warmth').was!.text)); expect(num(row(r, 'result-year').text!) / num(row(r, 'result-year').was!.text)).toBeCloseTo(1.5 ** 1.5, 1); shot(r, 'world');
  const wide = (l: number[][]) => Math.max(...l.map(p => p[0]!)) - Math.min(...l.map(p => p[0]!)), band = r.engine.mild(id)!.edges.map(l => wide(l)); expect(band[1]! / band[0]!).toBeCloseTo((373.15 / 273.15) ** 2, 2);
  r.m.tab(0, 2); expect(r.m.rows()[0]!.name).toBe('Distance'); expect(r.m.rows()[0]!.lead).toBe(r.engine.targets().find(t => t.id === id)!.name); expect(r.m.rows()[0]!.chosen).toBe(true); r.m.page!.row = 0; r.m.touch(); expect(r.m.duty().set[0]).toBe('Off'); expect(r.m.duty().right[0]).toBe('Go there'); shot(r, 'worlds'); r.m.press('set'); expect(Object.keys(r.engine.edits)).toEqual([]); expect(r.m.rows()[0]!.chosen).toBe(false); r.m.press('set'); expect(Number(r.engine.valuesOf(id).find(v => v.path.endsWith('orbit.a'))!.value)).toBeCloseTo(old * 1.5, 5);
  r.m.rows().find(x => x.id === 'undo-all')!.run!(); r.m.touch(); expect(Object.keys(r.engine.edits)).toEqual([]); expect(r.m.rows()).toEqual([]);
  // A result leads to its cause.
  r.m.tab(0, 0); r.m.touch(); expect(row(r, 'result-gravity').was).toBeUndefined(); r.m.page!.row = r.m.rows().findIndex(x => x.id === 'result-gravity'); r.m.touch(); expect(r.m.duty().set[0]).toBe('Mass'); shot(r, 'gravity'); r.m.press('set'); expect(r.m.rows()[r.m.page!.row]!.id).toBe(`value-${id}.mass`); r.m.page!.more = true; r.m.touch(); expect(r.m.rows().find(x => x.name === 'Seed')).toMatchObject({ text: '1720' });
});
it('draws the mild band seen from outside', () => {
  const r = begun('system:1720'); r.m.closePage(); r.m.act('map'); r.run(20); r.engine.toStep(1); r.run(20); r.engine.mapped = false; r.m.open('body', { slot: r.engine.targets().find(t => r.engine.mild(t.id))!.id }); shot(r, 'band'); expect([...r.dots.data].filter(c => c === GREEN).length).toBeGreaterThan(15);
});
it('puts the light of the stars back with the last change, to the last digit', () => {
  const r = begun('barred'), light = r.session.params.intrinsicLum1e6LsunR; row(r, 'gasFraction').type!('0.45'); r.m.touch(); row(r, 'bulge').type!('0.4'); r.m.touch(); expect(r.engine.changes().map(x => x.control.id).sort()).toEqual(['bulge', 'gasFraction']);
  r.m.tab(0, 1); r.m.runRow(r.m.rows().find(x => x.id === 'undo-all')!); expect(r.session.params.intrinsicLum1e6LsunR).toBe(light); expect(r.engine.changes()).toEqual([]);
});
it('opens a number for typing by a finger, by the pad and by the keyboard, in Edit and on a page of a world', () => {
  for (const scene of ['barred', 'system:1720']) {
    const r = begun(scene), i = r.m.rows().findIndex(x => x.type && !x.run), id = r.m.rows()[i]!.id, zone = (z: string) => r.draw().zones.find(x => x.id === z)!, open = () => { expect(r.m.typing?.id, scene).toBe(id); expect(zone('type-' + id).field, scene).toBeDefined(); r.m.typing = null; };
    // A finger: the line, and the same line again; or Type on the bottom line.
    r.m.hands.use('touch'); r.m.page!.row = i + 1; zone('row-' + id).act(); expect(r.m.typing).toBeNull(); zone('row-' + id).act(); open(); expect(zone('line-set').label).toBe('Type'); zone('line-set').act(); open();
    // The middle of the pad, drawn or real; and the keyboard, by Enter or by the number itself.
    zone('pad-set').act(); open(); r.hold('pad:0'); open(); r.hold('Enter'); open(); r.m.digit('4'); expect(r.m.typing!.text).toBe('4'); open();
  }
});
it('types a number over the lit value with its digits, and Enter sets it', () => {
  const r = begun('barred'); r.m.choose(1); r.m.digit('4'); r.m.digit('5'); expect(r.m.typing!.text).toBe('45'); expect(r.m.duty().set[0]).toBe('Set'); r.m.esc(); expect(r.m.typing).toBeNull(); r.m.press('set'); r.m.typed('0.45'); r.m.enter(); expect(r.m.typing).toBeNull(); expect(row(r, 'gasFraction').text).toBe('45 %');
});
it('lets seas freeze and boil with the distance of a sea world', () => {
  const r = begun('barred'); let id = ''; for (let n = 1; n < 400 && !id; n++) { r.engine.loadScene('system:' + n); id = r.engine.record!.bodies.find(b => b.make === 'sea' && b.kind === 'planet' && b.air > 3e4 && b.warmth > 275 && b.warmth < 300)?.id ?? ''; } expect(id).not.toBe('');
  r.m.closePage(); r.m.open('body', { slot: id }); const at = `value-${id}.orbit.a`, a = Number(row(r, at).typed), first = r.engine.waters(id)!.was; expect(first.seas).toBeGreaterThan(.2); expect(row(r, 'result-seas')).toBeUndefined();
  row(r, at).type!(String(a * 1.6)); r.m.touch(); expect(row(r, 'result-seas').text).toBe('0 %'); expect(row(r, 'result-ice').text).toBe('100 %'); shot(r, 'frozen');
  row(r, at).type!(String(a * .5)); r.m.touch(); expect(row(r, 'result-seas').text).toBe('0 %'); expect(r.engine.waters(id)!.now.ice).toBe(0);
});
it('tilts a world by its axis, and winds an arm by its end', () => {
  const pull = (r: ReturnType<typeof begun>, id: string, dx: number, dy: number) => { const zone = () => r.draw().zones.find(z => z.id === id)!, z = zone(); expect(z.loose).toBe(true); z.slide!(.5, .5, false); zone().slide!(.5 + dx / z.w, .5 + dy / z.h, true); r.m.touch(); return [zone().x - z.x, zone().y - z.y]; };
  const r = begun('system:33'), id = r.engine.nearest()!.id, at = `value-${id}.tilt`, tilt = () => Number(row(r, at).typed); r.m.page!.row = r.m.rows().findIndex(x => x.id === at); r.m.touch(); const first = tilt(), zone = r.draw().zones.find(z => z.id === 'axis')!; shot(r, 'axis-before');
  // Towards the way that a further tilt takes it.
  const b = r.engine.sphere(id)!, far = [1.25, 1.2, 1.15, 1.1, 1.06].find(k => { const p = r.engine.project(b.position.map((x, i) => x + r.engine.poleOf(id)![i]! * k * b.radiusM) as [number, number, number]); return p && p[1] / 2 >= 9; })!, to = (v: number) => { const p = r.engine.project(b.position.map((x, i) => x + r.engine.poleOf(id, v)![i]! * far * b.radiusM) as [number, number, number])!; return [p[0] / 2, p[1] / 2]; }, p = to(first), q = to(first + 40);
  const went = pull(r, 'axis', q[0]! - p[0]!, q[1]! - p[1]!); expect(tilt()).toBeCloseTo(first + 40, -0.5); expect(went[0]).toBeCloseTo(q[0]! - p[0]!, -0.5); shot(r, 'axis'); expect(zone.x).toBeGreaterThan(0);
  r.engine.history.undo(); r.m.touch(); expect(tilt()).toBeCloseTo(first, 5);
  const g = begun('spiral'); Object.defineProperty(g.session.renderer, 'structure', { get: () => discPattern(g.session.params).ctx }); row(g, 'more').run!(); g.m.touch(); const n = g.m.rows().findIndex(x => x.id === 'pitchDeg'); expect(n).toBeGreaterThan(-1); g.m.page!.row = n; g.m.touch(); const was = g.session.params.pitchDeg; shot(g, 'arm-before');
  pull(g, 'arm', 25, 40); expect(Math.abs(g.session.params.pitchDeg - was)).toBeGreaterThan(1); shot(g, 'arm'); g.engine.history.undo(); expect(g.session.params.pitchDeg).toBe(was);
});
