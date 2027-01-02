import { expect, it } from 'vitest';
import { LIVING, livingPlace, type LivingId } from '../../../../../../src/makers/life/flora/sites/all';
import { TALL_GRASSES } from '../../../../../../src/makers/life/flora/herbs/grasses';
import { sizeAt } from '../../../../../../src/makers/life/flora/growth/grow';
import type { Sprout } from '../../../../../../src/makers/life/flora/sites/wood/floor';
import type { Grown } from '../../../../../../src/makers/life/flora/sites/places';

type Row = readonly (string | number | boolean)[];
export interface Seen {
  eye: number[]; stems: Record<string, number[]>; some: Row[]; fallen?: number; light: number[];
  plants: Record<string, number[]>; herbs: Row[];
}
const ROOM_M = 40, SAME_M = 2e-3, SMALL = 2e-4;
const ringsOf = (name: string) => [{ from: 0, to: 8 }, { from: 9, to: name.startsWith('l-') ? 13 : 20 }] as const;

export function matchesOld(name: string, old: Seen, { shadeMoved = false, evenly = '' } = {}): void {
  it(`${name}: the plants of the old picture stand where they stood`, () => {
    const id = (name.includes('-') ? name : `s-${name}`) as LivingId;
    expect(LIVING).toContain(id);
    const place = livingPlace(id), [ex, ey] = place.foot!;
    [ex, ey, place.view.eye[2]].forEach((v, i) => expect(v).toBeCloseTo(old.eye[i]!, 3));

    const trees: Grown[] = [...place.trees(-ROOM_M, -ROOM_M, ROOM_M, ROOM_M)], tally: Record<string, [number, number]> = {};
    for (const { stem } of trees) { const t = tally[stem.S.name] ??= [0, 0]; t[0]++; t[1] += stem.S.H * sizeAt(stem.age).h; }
    expect(Object.keys(tally).sort()).toEqual(Object.keys(old.stems).sort());
    for (const [species, [count, tallM]] of Object.entries(old.stems)) {
      expect(tally[species]![0], species).toBe(count);
      expect(Math.abs(tally[species]![1] / tallM! - 1), species).toBeLessThan(1e-3);
    }
    for (const [species, x, y, z, age, crowd, R] of old.some as [string, ...number[]][]) {
      const t = trees.find(t => t.stem.S.name === species && Math.hypot(t.x + ex - x!, t.y + ey - y!) < SAME_M);
      expect(t, `${species} at ${x}, ${y}`).toBeDefined();
      [t!.stem.z - z!, t!.stem.age - age!, (t!.stem.crowd ?? 0) - crowd!, t!.stem.R - R!].forEach(d => expect(Math.abs(d)).toBeLessThan(SMALL));
    }
    if (old.fallen !== undefined) expect([...place.logs(-ROOM_M, -ROOM_M, ROOM_M, ROOM_M)]).toHaveLength(old.fallen);

    const sprouts = new Map<string, Sprout[]>(), counts: Record<string, number[]> = {};
    place.herbs.forEach((herb, q) => ringsOf(name).forEach((ring, band) => {
      const here = [...place.plants(q, band, -20, -20, 20, 20)].filter(s => { const r = Math.hypot(s.x, s.y); return r >= ring.from && r < ring.to; });
      sprouts.set(`${herb}${band}`, here);
      if (here.length) (counts[herb] ??= [0, 0])[band] = here.length;
    }));
    for (const herb of new Set([...Object.keys(counts), ...Object.keys(old.plants)])) for (const band of [0, 1]) {
      // source: 9775ead23, the tall grasses were sown into the meadows after the old pictures
      if (herb in TALL_GRASSES && !old.plants[herb]) continue;
      const now = counts[herb]?.[band] ?? 0, then = old.plants[herb]?.[band] ?? 0;
      if (herb === evenly) expect(Math.abs(now - then), herb).toBeLessThan(4 * Math.sqrt(now + then));
      else if (shadeMoved) expect(Math.abs(now - then), `${herb} ${now} for ${then}`).toBeLessThanOrEqual(3 + 0.02 * then);
      else expect(now, herb).toBe(then);
    }
    let lost = 0;
    for (const [herb, x, y, z, size, turn, form, thin] of old.herbs as [string, ...number[]][]) {
      if (herb === evenly) continue;
      const s = sprouts.get(`${herb}${thin! - 1}`)!.find(s => Math.hypot(s.x + ex - x!, s.y + ey - y!) < SAME_M);
      if (!s) { lost++; continue; }
      // source: sites/wood/floor.ts Sprout.wide, the old picture made a plant that stands for several as large all round as it covers; now it is as high as one and wider, over the same ground
      [s.z - z!, s.turn - turn!, s.form - form!, shadeMoved ? 0 : s.size * Math.sqrt(s.wide ?? 1) - size!].forEach(d => expect(Math.abs(d)).toBeLessThan(SMALL));
    }
    expect(lost).toBeLessThanOrEqual(shadeMoved ? 3 : 0);
  }, 90_000);
}
