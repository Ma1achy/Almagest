import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { heldStars } from './held-stars';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/look-${name}.png`, png(r.dots)); } };
function begun(scene: string) { const own = /^(system|two|black|sun|red)/.test(scene), r = rig(720, 450, own ? 'spiral' : scene); r.m.attach(r.engine); if (own) r.engine.loadScene(scene); r.run(5); r.m.settings.first = false; r.m.wake(); r.m.mode = 'orbit'; return r; }
const all = (r: ReturnType<typeof rig>) => [...r.engine.facts(), ...r.engine.further()].join(' | ');
it('tells of a galaxy: seed, kind and distance, then mass, gas and what is born', () => {
  const r = begun('barred'); r.m.look(); expect(r.engine.facts()[0]).toMatch(/^Seed \d+$/); shot(r, 'galaxy'); r.m.press('set'); expect(r.engine.further().join(' | ')).toMatch(/billion suns \| Gas \d+ % \| [\d.]+ new suns a year/); shot(r, 'galaxy-more');
  expect(r.draw().zones.filter(z => /^(line|mode)-/.test(z.id)).map(z => z.label)).toEqual(expect.arrayContaining(['Next', 'Less', 'Edit'])); expect(r.draw().zones.filter(z => z.id.startsWith('mode-'))).toHaveLength(1);
});
it('tells of a planet, a star and a hole from their records', () => {
  const r = begun('system:1719'); r.m.look(); expect(all(r)).toMatch(/ km \| [\d.]+ g \| .*°C \| (?:(?:Air|No air).* \| )?Day .* \| Year .* \| .*years/); r.m.further = true; shot(r, 'planet');
  const s = r.engine.targets().find(t => t.sun)!; r.engine.go(s.id); r.run(30); r.m.wake(); r.m.looking = true; r.m.further = true; expect(r.engine.kind()).toBe('Yellow star'); expect(all(r)).toMatch(/sun.* \| Spin .* \| .*years \| \d+ planets/); shot(r, 'star');
  const h = begun('black-hole-30'), hole = h.engine.record ? h : begun(h.engine.places.find(p => p.kind === 'Black hole')!.id); hole.m.look(); expect(hole.engine.kind()).toBe('Black hole'); expect(hole.engine.facts()).not.toContain('Black hole'); hole.m.further = true; expect(all(hole)).toMatch(/suns \| Spin 0 \| .* suns a year/); shot(hole, 'hole');
});
it('tells the place on the ground, and takes another typed over it', () => {
  const r = begun('two-suns'); r.engine.land(12.41, 63.07); r.run(40); r.m.wake(); r.m.look(); expect(r.engine.onGround).toBe(true); expect(r.engine.facts()).toContain('12.41° N 63.07° E'); shot(r, 'ground');
  expect(r.m.duty().set[0]).toBe('Place'); r.m.press('set'); expect(r.m.typing!.text).toMatch(/^12\.41 N 63\.07 E -?[\d.]+ m$/); shot(r, 'place'); r.m.typed('nowhere'); r.m.enter(); expect(r.m.typing).not.toBeNull();
  r.m.typed(`20.5 S 10 W ${Math.round(r.engine.groundAt(-20.5, -10)! + 300)} m`); r.m.enter(); expect(r.m.typing).toBeNull(); expect(r.engine.mapped).toBe(true); r.press('map-land'); r.run(40); const at = r.engine.over(r.engine.nearest()!); expect(at.lat).toBeCloseTo(-20.5, 1); expect(at.lon).toBeCloseTo(-10, 1); expect(at.height).toBeCloseTo(300, -1);
});
it('chooses a star of the galaxy: what it is and how many planets, then Go', () => {
  const r = begun('milky_way'); expect(r.engine.name()).toBe('Milky Way'); r.engine.setMode('fly'); const stars = heldStars(r).slice(); stars[0] = stars[0]!.slice(0, stars[0]!.length / 60); Object.assign(r.session.renderer, { heldStars: () => stars }); r.m.mode = 'orbit';
  const s = r.engine.aheadStar()!, at = r.engine.project(s.at)!; r.m.pick([at[0], at[1]]); expect(r.m.starred()!.word).toBe(s.word); const info = r.engine.starInfo(s); expect(info.name).not.toBe(''); expect(info.kind).toMatch(/star|dwarf/i); shot(r, 'picked'); expect(r.m.duty().set[0]).toBe('Go');
  r.m.press('set'); expect(r.engine.record).not.toBeNull(); r.run(30); expect(r.engine.name().replace(/ A$/, '')).toBe(info.name);
  expect(r.engine.record!.bodies.filter(b => b.kind === 'planet')).toHaveLength(info.planets);
});
