import { describe, expect, it } from 'vitest';
import { branchAt, livingAt } from '../../../../../../src/makers/life/biospheres/lineage/branch';
import { knockOn } from '../../../../../../src/makers/life/biospheres/lineage/knockon';
import { seededAtlas } from '../../../../../../src/makers/life/biospheres/lineage/planet/places';
import { usualWorld } from '../../../../../../src/makers/life/biospheres/lineage/planet/world';
import { worldChanges } from '../../../../../../src/makers/life/biospheres/lineage/planet/recorded';
import { treeOf } from '../../../../../../src/makers/life/biospheres/lineage/tree';
import { value } from '../kit';

const SEED = 7, atlas = seededAtlas(SEED), world = usualWorld(SEED);
const snapshot = (age: number, w = world) => JSON.stringify([...treeOf(w, atlas).at(age).held].map(([g, m]) => [g, [...m]]));

describe('the tree of life', () => {
  it('gives the same answer in any order of asking', () => {
    const forward = treeOf(world, atlas), back = treeOf(world, atlas);
    const ages = [1, 2.5, 3.7, 4.2, 4.5];
    const a = ages.map(age => JSON.stringify([...forward.at(age).held].map(([g, m]) => [g, [...m]])));
    const b = [...ages].reverse().map(age => JSON.stringify([...back.at(age).held].map(([g, m]) => [g, [...m]]))).reverse();
    expect(a).toEqual(b);
    expect(snapshot(4.2)).toBe(a[3]);
  });

  it('splits from causes, ends branches and fills what they leave', () => {
    const { branches, endings } = treeOf(world, atlas).at(4.5);
    const causes = new Set([...branches.values()].map(b => b.cause));
    expect([...causes].sort()).toEqual(expect.arrayContaining(['filled', 'first', 'parted']));
    expect(endings.length).toBeGreaterThan(10);
    for (const b of branches.values()) if (b.parent) expect(branches.get(b.parent)!.bornStep).toBeLessThanOrEqual(b.bornStep);
  });

  it('answers a branch alone, with traits that drift and a body from the one maker', () => {
    const { living } = livingAt(world, atlas, 4.5);
    const id = living.find(l => l.guild === 'grazer')!.id;
    const now = value(branchAt(world, atlas, id, 4.5));
    expect(now.places.length).toBeGreaterThan(0);
    expect(now.record.body.massKg.value).toBeGreaterThan(0);
    expect(now.record.role).toBe('eater');
    const later = value(branchAt(world, atlas, id, Math.min(4.5, now.bornGyr + 0.02)));
    expect(later.traits.warmthC).not.toBe(now.traits.warmthC);
    expect(branchAt(world, atlas, 'grazer:none', 4.5).ok).toBe(false);
  });

  it('fills the place of a branch that is taken out, and tells the steps', () => {
    const { living } = livingAt(world, atlas, 4.3);
    const id = living.filter(l => l.guild === 'plant').sort((a, b) => b.places.length - a.places.length)[0]!.id;
    const after = usualWorld(SEED, {}, [{ kind: 'extinct', lineage: id, sinceGyr: 4.3 }]);
    expect(snapshot(4.29, after)).toBe(snapshot(4.29));
    const at = livingAt(after, atlas, 4.34);
    expect(at.living.some(l => l.id === id)).toBe(false);
    expect(at.living.filter(l => l.guild === 'plant').length).toBeGreaterThan(0);
    expect(knockOn(world, after, atlas, 4.304).some(s => s.of === 'life' && s.what === id && s.after === 'gone')).toBe(true);
  });

  it('runs a change of the star down through air, sea, places, food, life and peoples', () => {
    const dim = usualWorld(SEED, {}, [{ kind: 'light', factor: 0.9, sinceGyr: 4.4 }]);
    expect(snapshot(4.39, dim)).toBe(snapshot(4.39));
    const steps = knockOn(world, dim, atlas, 4.5);
    for (const of of ['star', 'air', 'sea', 'food', 'life', 'peoples'] as const) expect(steps.some(s => s.of === of), of).toBe(true);
    expect(steps.find(s => s.of === 'air')!.why).toBeTruthy();
  });

  it('reads recorded changes and refuses nonsense', () => {
    const record = (field: string, v: number | string) => ({ op: 'set' as const, address: {} as never, field, value: v, since: '0', order: 0 });
    const changes = (records: ReturnType<typeof record>[]) => ({ state: 'as made', version: 1, records, value: () => undefined, tile: () => undefined });
    expect(value(worldChanges(changes([record('@lineage.light', 0.8)]), 4.5))).toEqual([{ kind: 'light', factor: 0.8, sinceGyr: 4.5 }]);
    expect(worldChanges(changes([record('@lineage.water', 'wet')]), 4.5).ok).toBe(false);
  });
});
