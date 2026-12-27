/** What old-places.test.ts asks of every living place, asked of the solved lands: each takes its maker up to a minute, so they are shared out over three files. */
import { beforeEach, expect, it } from 'vitest';
import { SUBSTANCES } from '../../../../../src/engine/matter/surface/substances';
import { livingPlace } from '../../../../../src/makers/flora/sites/all';
import { TREES } from '../../../../../src/makers/flora/trees/all';
import { LANDS } from '../../../../../src/makers/ground/niches';
import { PLANT } from '../../../../../src/kinds/herb/plants';
import { matterOf } from '../../../../../src/kinds/tree/index';

export function asksOfLands(part: number): void {
  const names = new Set(SUBSTANCES.map(s => s.id));
  // A maker holds the worker: what vitest has asked of its parent must be answered before.
  beforeEach(() => new Promise<void>(done => { setTimeout(done, 400); }));
  it.each(LANDS.filter((_, n) => n % 3 === part))('%s has ground, an eye, plants and trees that the engine knows', land => {
    const id = `n-${land}` as const, p = livingPlace(id), g = p.ground(0.4, 0.3, 0.05), v = p.view;
    expect([g.z, ...g.sent, ...v.eye, ...v.look, v.fov].every(Number.isFinite), id).toBe(true); expect(g.sent.every(x => x > 0 && x < 1), id).toBe(true); expect(v.eye[2], id).toBeGreaterThan(p.base(0, 0));
    for (const h of p.herbs) expect(h in PLANT, `${h} of ${id}`).toBe(true);
    let n = 0; for (const t of p.trees(-40, -40, 40, 40)) { n++; expect(TREES[t.stem.S.name], t.stem.S.name).toBeDefined(); expect(names.has(`tree ${t.stem.S.name} leaf`), t.stem.S.name).toBe(true); expect(() => matterOf(t.stem.S.name, 0)).not.toThrow(); }
    expect(n + p.herbs.length, id).toBeGreaterThan(0);
  }, 300000);
}
