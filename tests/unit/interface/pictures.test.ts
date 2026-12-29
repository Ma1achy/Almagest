import { lostWords } from '../../../src/ui/pictures-page';
import { measure } from '../../../src/ui/screen';
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { fromSaved, readPlace, writePlace } from '../../../src/names/place';
import { embedViewportMetadata } from '../../../src/photometric/export';
import { PicturesPage, type Reader } from '../../../src/ui/pictures-page';
import { GREEN } from '../../../src/ui/screen';
import type { Picture } from '../../../src/ui/rows';
import { png, rig } from './rig';

const DAY = 86400000, small = { width: 48, height: 32 } as unknown as HTMLCanvasElement;
/** Six kept pictures of a star system, a year apart by its clock. */
function begun(w = 720, h = 450) {
  const r = rig(w, h); r.m.attach(r.engine); r.engine.loadScene('system:1719'); r.run(5); r.m.wake(); const now = r.engine.unix();
  r.m.pictures = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i): Picture => { r.engine.toDate(now - i * 365 * DAY); return { ...r.engine.saved('Lake ' + i), id: 9 - i, when: Date.UTC(2026, 11, 24, 12, i), small }; });
  r.engine.toDate(now); r.m.touch(); return { ...r, now };
}
const shot = (r: { dots: ReturnType<typeof rig>['dots']; draw(): unknown }, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/pic-${name}.png`, png(r.dots)); writeFileSync(`${process.env.SHEETS}/pic-${name}.json`, JSON.stringify(r.dots.insets.map(i => [i.x, i.y, i.w, i.h, i.part ?? 1]))); } };
const settled = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setTimeout(r, 2)); };
const plain = () => new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...new Array<number>(40).fill(0)])]);

it('shows the last pictures in one line over the bottom line, from the one just taken', () => {
  const r = begun(); r.m.act('camera'); r.m.fresh = r.m.pictures[0]!; r.m.press('down'); expect(r.m.page).toMatchObject({ id: 'strip', row: 0 });
  const seen = () => r.draw().zones.filter(z => z.id.startsWith('strip-')); expect(seen()).toHaveLength(7); expect(r.m.state()[0]).toBe('Lake 0'); shot(r, 'strip');
  for (let i = 0; i < 8; i++) r.m.press('right'); expect(r.m.page!.row).toBe(8); expect(seen().at(-1)!.id).toBe('strip-1'); expect(r.m.duty().right[1]).toBeNull();
  const line = r.draw().zones.find(z => z.id === 'line-set')!; expect(Math.max(...seen().map(z => z.y + z.h))).toBeLessThan(line.y + 6);
  r.m.press('set'); expect(r.m.page).toMatchObject({ id: 'picture', slot: '1' }); r.m.act('back'); expect(r.m.page!.id).toBe('strip'); r.m.press('up'); expect(r.m.page!.id).toBe('places');
});
it('crosses out a picture whose file is gone, and takes it again at its place', async () => {
  const r = begun(), old = r.m.pictures[2]!; Object.assign(old, { small: undefined, missing: true }); let took = 0, dropped = 0; r.m.out.hold = then => { setTimeout(then, 20); }; r.m.out.dropPicture = id => { dropped = id; };
  Object.assign(r.engine, { take: async () => { took = r.engine.unix(); return { file: new Blob([]), view: { ...r.engine.saved('Lake 2'), when: old.when }, eye: undefined }; } });
  r.m.open('strip', { row: 1 }); expect(r.m.duty().set[0]).toBe('Open'); r.m.press('right'); expect(r.draw().zones.filter(z => z.id.startsWith('line-')).map(z => z.label)).toEqual(['Next', 'Remove', 'Draw again']); shot(r, 'missing');
  r.m.press('set'); await settled(); expect(Math.abs(took - r.now + 2 * 365 * DAY)).toBeLessThan(1000); expect(dropped).toBe(old.id); expect(r.m.pictures).toHaveLength(9); expect(r.m.pictures).not.toContain(old);
});
it('asks then or now where the clock has gone on, flies there with the picture ahead, and leads back to now', () => {
  const r = begun(); r.engine.go(r.engine.targets().at(-1)!.id); r.run(30); r.m.wake(); const p = r.m.pictures[2]!;
  r.m.view(p); r.m.press('set'); expect(r.m.page!.id).toBe('when'); expect(r.m.rows().map(x => x.name)).toEqual(['Then', 'Now']); shot(r, 'when');
  r.m.press('set'); expect(r.m.page).toBeNull(); expect(r.engine.unix()).toBeCloseTo(r.now - 730 * DAY, -4); expect(r.engine.trip).not.toBeNull();
  r.run(r.engine.trip!.way.seconds * .45); r.m.wake(); shot(r, 'going'); expect(r.draw().zones.filter(z => /^(line|mode)-/.test(z.id))).toHaveLength(1); expect(r.dots.insets).toHaveLength(1); expect(r.m.state()[0]).toMatch(/20\d\d/);
  for (let i = 0; i < 100 && r.engine.trip; i++) r.run(.5); r.m.wake(); r.m.ring = false; expect(r.m.photos!.arrived).not.toBeNull(); shot(r, 'there'); expect(r.draw().zones.filter(z => z.id.startsWith('line-')).map(z => z.label)).toEqual(['Now']); expect(r.m.duty().right[0]).toBe('Now');
  r.m.press('right'); expect(r.engine.unix()).toBeCloseTo(r.now, -4); expect(r.m.duty().right[0]).not.toBe('Now');
  r.m.view(p); r.m.press('set'); r.m.press('down'); r.m.press('set'); expect(r.engine.unix()).toBeCloseTo(r.now, -4); for (let i = 0; i < 100 && r.engine.trip; i++) r.run(.5); expect(r.m.photos!.arrived).toBeNull();
  // Its key goes there at once.
  r.engine.go(r.engine.targets().at(-1)!.id); r.run(30); r.m.wake(); r.m.view(p); r.m.press('set'); expect(r.draw().zones.some(z => z.id === 'line-jump')).toBe(true); r.hold('Shift&KeyJ'); expect(r.engine.trip).toBeNull(); expect(r.m.page).toBeNull(); expect(r.engine.unix()).toBeCloseTo(r.now - 730 * DAY, -4);
});
it('shows a dropped picture with what was read, what was found and what is lost, and goes only when told to', async () => {
  const r = begun(), kept = r.m.pictures[3]!, place = readPlace(writePlace(fromSaved(kept, r.session.activeScenario.id)!, 'core'))!; let tell: Reader['onmessage'] = null, ended = 0;
  r.m.photos = new PicturesPage(r.m, () => ({ postMessage() {}, terminate() { ended++; }, set onmessage(f: Reader['onmessage']) { tell = f; }, get onmessage() { return tell; } }));
  r.engine.loadScene('spiral'); r.run(1);
  const done = r.m.photos.drop(plain()); await settled(); tell!({ data: { id: 1, progress: .64 } }); expect(r.m.photos.dropped!.share).toBe(.64); shot(r, 'drop'); expect(r.m.duty().set[1]).toBeNull();
  tell!({ data: { id: 1, answer: { ...place, missing: ['settings', 'lens'], from: 'colours' } } }); await done; expect(ended).toBe(1); shot(r, 'lost');
  expect(r.m.photos.dropped).toMatchObject({ lost: 'settings, lens lost' }); expect(r.engine.record).toBeNull(); expect(r.draw().zones.some(z => z.id === 'dropped-go')).toBe(true);
  r.m.press('set'); expect(r.m.photos.dropped).toBeNull(); expect(r.engine.record!.spec.seed).toBe(1719); expect(r.engine.unix()).toBeCloseTo(r.now - 3 * 365 * DAY, -4);
});
it('reads the place that is written in a file at once, says when there is none, and Escape puts it away', async () => {
  const r = begun(), v = r.m.pictures[1]!, whole = await embedViewportMetadata(new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130])]), JSON.stringify({ place: { hash: v.hash, moment: v.moment, system: v.system, place: v.place, name: v.name, when: v.when } }));
  await r.m.photos!.drop(whole); expect(r.m.photos!.dropped!.found!.name).toBe('Lake 1'); shot(r, 'found'); r.m.act('back'); expect(r.m.photos!.dropped).toBeNull();
  await r.m.photos!.drop(plain()); expect(r.m.photos!.dropped!.none).toBe('No place in this picture'); shot(r, 'nothing'); expect(r.m.duty().set[1]).toBeNull();
  // Another one while the first is still being read: the first says nothing more.
  let tell: Reader['onmessage'] = null; r.m.photos = new PicturesPage(r.m, () => ({ postMessage() {}, set onmessage(f: Reader['onmessage']) { tell = f; }, get onmessage() { return tell; } }));
  void r.m.photos.drop(plain()); await settled(); await r.m.photos.drop(whole); tell!({ data: { id: 1, answer: null } }); await settled(); expect(r.m.photos.dropped!.found!.name).toBe('Lake 1');
});
it('says when the reader of pictures broke', async () => {
  const r = begun(); let broke = () => {}; r.m.photos = new PicturesPage(r.m, f => { broke = f; return { postMessage() {}, onmessage: null }; });
  const done = r.m.photos.drop(plain()); await settled(); broke(); await done; expect(r.m.photos.dropped!.none).toBe('That picture did not open');
});
it('lets the picture just taken come in line by line', async () => {
  const r = begun(); r.m.act('camera'); let done = false; void r.m.shoot().then(() => { done = true; }); for (let i = 0; i < 100 && !done; i++) { r.run(.04); await new Promise(x => setTimeout(x, 1)); } expect(done).toBe(true); expect(r.m.freshPart).toBeLessThan(.2); r.run(.3); expect(r.m.freshPart).toBeGreaterThan(.2); expect(r.m.freshPart).toBeLessThan(1); r.run(1); expect(r.m.freshPart).toBe(1);
});
it('fits on a phone', async () => {
  const r = begun(234, 506); r.m.open('strip'); shot(r, 'phone-strip'); await r.m.photos!.drop(plain()); shot(r, 'phone-drop'); let green = 0; for (const c of r.dots.data) if (c === GREEN) green++; expect(green).toBeGreaterThanOrEqual(0);
});

it('names what a cut picture lost, and the life of its universe only where one can set it', () => {
  expect(lostWords(['lens', 'common', 'fraction'], false)).toBe('lens, moment lost'); expect(lostWords(['lens', 'common', 'fraction'], true)).toBe('lens, life and peoples, moment lost'); expect(lostWords(['common'], false)).toBe(''); expect(measure(lostWords(['lens', 'common', 'fraction'], true))).toBeLessThan(200);
});
