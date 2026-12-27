/** Find knows the named places of the world one is at, once its worker has looked for them. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { landmarks } from '../../../src/kinds/planet/land/landmarks';
import * as say from '../../../src/ui/say';
import { PlacesNear, type MarkPort } from '../../../src/ui/places-near';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/marks-${name}.png`, png(r.dots)); } };
function begun(scene: string, breaks = false) {
  const r = rig(720, 450, 'spiral'), jobs: (() => void)[] = []; let made = 0; r.m.attach(r.engine);
  const port = (failed: () => void): MarkPort => { made++; const p: MarkPort = { onmessage: null, terminate() {}, postMessage(j) { jobs.push(() => { if (breaks) failed(); else p.onmessage!({ data: { id: j.id, marks: landmarks(j.marks.land, j.marks.radiusM) } }); }); } }; return p; };
  Object.assign(r.engine, { marked: new PlacesNear(() => r.engine.onChange(), port) });
  r.engine.loadScene(scene); r.run(5); r.m.settings.first = false; r.m.wake(); r.m.ring = false; r.m.open('find'); r.m.tab(0, r.m.tabs().indexOf('Near')); r.m.touch(); return { r, jobs, count: () => made };
}
const landmarkHigh = (r: ReturnType<typeof rig>, name: string) => r.engine.landmarks().find(p => p.name === name)!.size * 1000;
const named = (r: ReturnType<typeof rig>) => r.m.rows().filter(x => x.id.startsWith('mark-'));
it('shows them when they are known, asks once, and goes there', () => {
  const { r, jobs, count } = begun('wet-world'); expect(named(r)).toEqual([]); for (let i = 0; i < 5; i++) { r.m.touch(); r.m.rows(); } expect(count()).toBe(1); jobs[0]!(); r.m.touch();
  const all = named(r); expect(all.length).toBe(6); expect(new Set(all.map(x => x.name)).size).toBe(all.length); r.m.page!.row = r.m.rows().indexOf(all[0]!); shot(r, 'near'); expect(count()).toBe(1);
  const peak = r.engine.landmarks().find(p => p.kind === 'peak')!, top = { name: peak.name, spot: [peak.lat, peak.lon] as const }; expect(top.name).toMatch(/^Mount /); r.m.typed(top.name.toLowerCase()); r.m.touch(); const found = () => r.m.rows().find(x => !x.head)!; expect(found().name).toBe(top.name); shot(r, 'typed');
  // The grey number is how far it is from the eye; how high it is stands on the line, and is told on the way there.
  const high = found().size!; r.m.page!.row = r.m.rows().indexOf(found()); expect(r.m.state()[0]).toBe(high); expect(high).toMatch(/ m$/); expect(found().lead).toBe(say.length(r.engine.farTo(top.spot![0], top.spot![1], landmarkHigh(r, top.name))));
  found().run!(); expect(r.engine.mapped).toBe(true); r.press('map-land'); expect(r.m.told!.text).toBe(top.name + ', ' + high); r.run(60); const at = r.engine.over(r.engine.nearest()!); expect(at.lat).toBeCloseTo(top.spot![0], 0); expect(at.lon).toBeCloseTo(top.spot![1], 0); expect(at.height).toBeGreaterThan(100); expect(r.m.search!.lifted).toEqual([]);
}, 120000);
it('names craters on a dry world, and none out among the galaxies', () => {
  const { r, jobs } = begun('dry-world'); r.m.rows(); jobs[0]!(); r.m.touch(); expect(named(r).filter(x => x.says!.startsWith('crater')).length).toBeGreaterThan(3); shot(r, 'dry');
  const g = rig(720, 450, 'barred'); g.m.attach(g.engine); g.m.open('find'); expect(named(g)).toEqual([]); expect(g.engine.landmarks()).toEqual([]);
}, 120000);
it('goes on without them where the worker breaks', () => { const { r, jobs, count } = begun('dry-world', true); r.m.rows(); jobs[0]!(); r.m.touch(); expect(named(r)).toEqual([]); for (let i = 0; i < 4; i++) { r.m.touch(); r.m.rows(); } expect(count()).toBe(1); expect(r.m.rows().length).toBeGreaterThan(0); });
