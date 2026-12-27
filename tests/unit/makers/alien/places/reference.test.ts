import '../../../../../src/makers/alien/ossar/code';
import { expect, it } from 'vitest';
import { SUBSTANCES } from '../../../../../src/engine/matter/surface/substances';
import { LIVING, livingPlace } from '../../../../../src/makers/flora/sites/all';
import { TREES } from '../../../../../src/makers/flora/trees/all';
import { aboutPlace, castOf, groundAt, handLaid, MAKERS, PIECE, isRiver } from '../../../../../src/makers/ground/core';
import { nicheOf } from '../../../../../src/makers/ground/niches';
import { matterOf } from '../../../../../src/kinds/tree/index';
import { PLANT } from '../../../../../src/kinds/herb/plants';

const names = new Set(SUBSTANCES.map(s => s.id));
it('has every place of living-ground, plant-kinds and living-places, with plants, trees and colours that the engine knows', () => {
  expect(LIVING.length).toBeGreaterThan(70); for (const id of ['p-rainforest', 'p-gale', 'c-fungi', 's-redwoods', 's-heavy', 'l-bog', 'l-taiga', 'l-river', 'l-volcanic', 'l-year-autumn']) expect(LIVING, id).toContain(id);
  // Solved lands take their maker up to a minute each: niche-lands-….test.ts asks the same of them.
  for (const id of LIVING) {
    if (nicheOf(id)) continue;
    const p = livingPlace(id), g = p.ground(0.4, 0.3, 0.05), v = p.view;
    expect([g.z, ...g.sent, ...v.eye, ...v.look, v.fov].every(Number.isFinite), id).toBe(true); expect(g.sent.every(x => x > 0 && x < 1), id).toBe(true); expect(v.eye[2], id).toBeGreaterThan(p.base(0, 0));
    for (const h of p.herbs) expect(h in PLANT, `${h} of ${id}`).toBe(true);
    for (const t of p.trees(-12, -12, 12, 12)) { expect(TREES[t.stem.S.name], t.stem.S.name).toBeDefined(); expect(names.has(`tree ${t.stem.S.name} leaf`), t.stem.S.name).toBe(true); expect(() => matterOf(t.stem.S.name, Math.round(8 * (t.look?.autumn ?? 0)))).not.toThrow(); }
  }
}, 600000);
it('has every stony place of ground-close that needs no file, with its bodies set by hand and its water', () => {
  for (const m of MAKERS) if (m !== 'valley' && m !== 'beech wood') { const a = aboutPlace(m), [z, ...sent] = groundAt(m, [1, 1], 0.02).slice(0, 4); expect([z!, ...sent, ...a.eye].every(Number.isFinite), m).toBe(true); expect(a.eye[2] - (isRiver(m) ? groundAt(m, a.eye.slice(0, 2), 0.02)[0]! : 0), m).toBeGreaterThan(0.1); expect(handLaid(m).length / PIECE, m).toBe(a.hand); }
  expect(aboutPlace('columns').hand).toBe(993); expect(aboutPlace('honeycomb').hand).toBe(6); expect(aboutPlace('river-bed').water).toBeCloseTo(-0.17, 5); expect(aboutPlace('mars').water).toBeNull();
  const one = castOf('honeycomb', handLaid('honeycomb')[13]!, 40)!; expect(one.index.length).toBeGreaterThan(300); expect(Math.max(...one.index)).toBeLessThan(one.corners.length / 12);
}, 600000);
