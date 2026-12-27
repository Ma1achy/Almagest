import { expect, it } from 'vitest';
import { WORDS, cameras, films } from '../../../src/ui/camera-list';
import { Sift } from '../../../src/ui/sift';
import { rig } from './rig';

const names = (l: readonly { row: { name: string } }[]) => l.map(x => x.row.name);
it('gives every camera a line, a kind and words that exist', () => {
  const r = rig(), all = cameras(r.engine), known = new Set(WORDS.map(w => w.id)); expect(all.length).toBeGreaterThan(70); expect(new Set(all.map(x => x.row.id)).size).toBe(all.length); expect(new Set(names(all)).size, names(all).filter((n, i, a) => a.indexOf(n) !== i).join()).toBe(all.length);
  for (const x of all) for (const w of x.words!) expect(known.has(w), `${x.row.name}: ${w}`).toBe(true); expect(all.filter(x => x.row.lit).length).toBeLessThanOrEqual(1);
  // No device of the old list is missing: the same name, or a film camera.
  const old = r.engine.film.devices(r.session).filter(d => d.group !== 'Film').map(d => d.name); expect(old.filter(n => !names(all).includes(n))).toEqual([]);
  for (const w of ['film camera', 'instant', 'cinema', 'digital', 'telescope', 'eye', 'ideal', 'in space', 'on the ground', 'ultraviolet', 'visible', 'infrared']) expect(all.some(x => x.words!.includes(w)), w).toBe(true);
  console.log(all.map(x => `${x.row.group} | ${x.row.name} | ${x.row.lead ?? ''} | ${x.words!.join(', ')}`).join('\n'));
});
it('narrows by words and forgives a slip', () => {
  const r = rig(), all = cameras(r.engine), s = new Sift(() => {}); s.words = WORDS; s.press('telescope'); s.press('ultraviolet'); expect(s.best(all).map(x => x.name)).toEqual(expect.arrayContaining(['GALEX'])); expect(s.best(all).length).toBeLessThan(6);
  s.clear(); s.type('poloroid'); expect(s.best(all).slice(0, 3).every(x => /Polaroid/.test(x.name))).toBe(true); s.type('hubble'); expect(s.best(all)[0]!.name).toMatch(/^Hubble/);
});
it('offers only films that fit the camera in use, and puts them in', () => {
  const r = rig(), e = r.engine, S = r.session; expect(films(e)).toEqual([]); e.film.useFilm(S, 'portra'); const all = films(e), n = names(all.map(x => x.entry)); expect(n).toContain('Kodak Portra 400'); expect(n.join()).not.toMatch(/SX-70|Instax/); expect(all.filter(x => x.entry.row.lit)).toHaveLength(1);
  const known = new Set(WORDS.map(w => w.id)); for (const x of all) for (const w of x.entry.words!) expect(known.has(w), w).toBe(true);
  const body = e.film.partName(S, 'body'); for (const x of all) { e.film.useFilm(S, x.film); expect(e.film.partName(S, 'body')).toBe(body); }
  e.film.useFilm(S, 'instant'); expect(names(films(e).map(x => x.entry)).every(x => !/Portra/.test(x))).toBe(true);
}, 60000);
it('keeps the film that is in the camera when another camera takes it too', () => {
  const r = rig(), e = r.engine, S = r.session; e.film.useFilm(S, 'trix'); const pentax = cameras(e).find(x => /K1000/.test(x.row.name))!; e.film.useDevice(S, pentax.device!); expect(e.film.partName(S, 'stock')).toMatch(/Tri-X/); expect(e.film.partName(S, 'body')).toMatch(/K1000/);
});
