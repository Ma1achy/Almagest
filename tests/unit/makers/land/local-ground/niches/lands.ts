import { beforeEach, expect, it } from 'vitest';
import { SUBSTANCES } from '../../../../../../src/makers/shared/stuffs/substances';
import { livingPlace } from '../../../../../../src/makers/life/flora/sites/all';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';
import { LANDS } from '../../../../../../src/makers/land/local-ground/niches';
import { PLANT } from '../../../../../../src/makers/life/flora/herbs/records';
import { matterOf } from '../../../../../../src/engine/simulate/life/tree/record';

export function asksOfLands(part: number): void {
  const names = new Set(SUBSTANCES.map(s => s.id));
  beforeEach(() => new Promise<void>(done => { setTimeout(done, 400); }));
  it.each(LANDS.filter((_, n) => n % 3 === part))('%s has ground, an eye, plants and trees that the engine knows', land => {
    const id = `n-${land}` as const, p = livingPlace(id), g = p.ground(0.4, 0.3, 0.05), v = p.view;
    expect([g.z, ...g.sent, ...v.eye, ...v.look, v.fov].every(Number.isFinite), id).toBe(true); expect(g.sent.every(x => x > 0 && x < 1), id).toBe(true); expect(v.eye[2], id).toBeGreaterThan(p.base(0, 0));
    for (const h of p.herbs) expect(h in PLANT, `${h} of ${id}`).toBe(true);
    let n = 0; for (const t of p.trees(-40, -40, 40, 40)) { n++; expect(TREES[t.stem.S.name], t.stem.S.name).toBeDefined(); expect(names.has(`tree ${t.stem.S.name} leaf`), t.stem.S.name).toBe(true); expect(() => matterOf(t.stem.S.name, 0)).not.toThrow(); }
    expect(n + p.herbs.length, id).toBeGreaterThan(0);
  }, 300000);
}
