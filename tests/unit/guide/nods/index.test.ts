/** The small finds (src/guide/nods): every one that is drawn has its record, its credit and a page that hides until it is found; the rule gives the same to everybody. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { faults } from '../../../../src/guide/record';
import { Book } from '../../../../src/guide/keep';
import { leaf } from '../../../../src/guide/open';
import { PICTURES } from '../../../../src/makers/made/pictures';
import { LIST } from '../../../../src/ui/search/listed';
import { CREDITS, credited } from '../../../../src/guide/nods/credits';
import { findOf, nodsGuide } from '../../../../src/guide/nods/guide';
import { all, home, next, nodAt, open, type Host } from '../../../../src/guide/nods/rule';

const drawn = [...new Set(PICTURES.map(p => findOf(p[0])).filter((x): x is string => !!x))];
it('has a credit for every drawn find, for the little system and for its engineers, and the readme has them all', () => {
  expect(drawn).toHaveLength(34); expect(Object.keys(CREDITS).sort()).toEqual([...drawn, '4546b'].sort()); const readme = readFileSync('README.md', 'utf8');
  for (const [id, of] of Object.entries(CREDITS)) { expect(credited(id), id).toMatch(/\w/); for (const [who, what] of of) { expect(readme, id).toContain(what); if (who) expect(readme, id).toContain(who); } }
});
it('has a page for each that shows its credit once a picture was taken there, and nothing before', () => {
  const g = nodsGuide(), kept = new Map<string, string>(), book = new Book({ get: k => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } }, '1'); expect(faults(g)).toEqual([]); expect(g.pages.map(p => p.id.slice(5)).sort()).toEqual([...drawn].sort());
  const page = g.pages.find(p => p.id === 'nods/ranks')!; expect(leaf(g, page, book)).toBeNull();
  const news = book.take({ id: '1', time: 5n, band: 'visible', width: 1600, height: 1000, span: 0, sights: [{ id: page.id, pixels: 2e5, across: 500, whole: 2e5, blur: 0, light: 0.3, signal: 100, distance: 1 }] }, [g]); expect(news.map(n => n.page)).toEqual([page.id]);
  const l = leaf(g, page, book); expect(l?.state).toBe('found'); if (l?.state === 'found') expect(l.shown.parts.map(p => p.source)).toEqual(['Tomohiro Nishikado, Space Invaders (1978)']); expect(g.pages.filter(p => leaf(g, p, book))).toHaveLength(1);
});
it('lists the little system by name and leaves the finds to be found', () => { const names = PICTURES.map(p => [p[0], findOf(p[0])] as const).filter(([, f]) => f); for (const [n, f] of names) expect(LIST.some(x => x.id === `made ${n}`), n).toBe(f === 'little' || f === 'green'); });
it('gives everybody the same: by address alone, in any order, and none when off', () => {
  const list = all(), hosts: Host[] = Array.from({ length: 4000 }, (_, i) => ({ address: `s${i}/p2`, kind: 'world', facts: { T: 15, air: 1, sea: 0.1, life: 'plants', g: 9.8 } })), at = (l: typeof list, h: Host[]) => new Map(h.map(x => [x.address, nodAt(7, x, l)?.id ?? null]));
  expect(list).toHaveLength(60); const a = at(list, hosts), b = at([...list].reverse(), [...hosts].reverse()); for (const [k, v] of a) expect(b.get(k)).toBe(v); expect([...a.values()].filter(Boolean).length).toBeGreaterThan(3);
  expect(nodAt(7, hosts[0]!, list, { on: false, much: 4 })).toBeNull();
  const one = list.find(n => n.id === 'nines')!, ask = (k: number) => ({ ...hosts[k]!, facts: Object.fromEntries(Object.entries(one.needs).map(([q, w]) => [q, Array.isArray(w) ? typeof w[0] === 'number' ? (w[0] + (w[1] as number)) / 2 : w[0]! : w === 'any' ? 'plants' : w])) as Host['facts'] }), s = { on: true, much: 1, imaginedLife: true, imaginedPeople: true, people: true };
  expect(home(7, one, ask, s)?.address).toBe(home(7, one, ask, s)?.address); const slow = list.find(n => n.id === 'slow-stones')!, t = next(7, slow, 's1/p2', 1000)!; expect(open(7, slow, 's1/p2', { t })).toBe(true); expect(open(7, slow, 's1/p2', { t: t + 5 })).toBe(false);
});
