import { expect, it } from 'vitest';
import { begin, placeFor, unsettled, type Added } from '../../../../src/universe/systems/add';
import { applyEdits, edited, readEdits } from '../../../../src/universe/systems/edit';
import { makeSystem } from '../../../../src/universe/systems/make';
import { bodyOf, stars } from '../../../../src/universe/systems/record';
import { trouble } from '../../../../src/universe/systems/orbits/stable';
import { places } from '../../../../src/universe/systems/orbits/orbit';
import { worldPairsAt } from '../../../../src/universe/births/doubles';

const broken = (o: unknown, at = ''): string[] => typeof o === 'number' ? Number.isFinite(o) ? [] : [at] : o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => broken(v, at + '.' + k)) : [];
const spec = (seed: number, count = 1) => makeSystem({ seed, mass: 1, age: 4.6, metals: 0, stars: count }), kinds: Added[] = ['planet', 'moon', 'twin', 'ring', 'belt', 'star'];
it('puts every kind there, sound in all its numbers, the same from a link', () => {
  let tried = 0;
  for (let seed = 1; seed < 40; seed++) {
    const s = spec(seed), near = s.bodies.find(b => b.kind === 'planet'); if (!near) continue;
    for (const kind of kinds) {
      const p = placeFor(s, kind, near.id); if (!p) continue; tried++;
      const e = p.at(begin(s, p)), out = edited(s, readEdits(JSON.parse(JSON.stringify(e)))); expect(out, `${seed} ${kind}`).toEqual(edited(s, e)); expect(broken(out), `${seed} ${kind}`).toEqual([]);
      if (kind === 'ring') expect(bodyOf(out, near.id)!.ring!.outer).toBeGreaterThan(bodyOf(out, near.id)!.radius); else if (kind === 'belt') expect(out.belts).toHaveLength(s.belts.length + 1);
      else { const b = bodyOf(out, p.id)!; expect(b.warmth, `${seed} ${kind}`).toBeGreaterThan(0); for (const v of [b.mass, b.radius]) expect(v).toBeGreaterThan(0); expect(out.bodies).toHaveLength(s.bodies.length + 1); }
    }
  }
  expect(tried).toBeGreaterThan(60);
});
it('begins where all lasts, wherever such a place is, and says when a neighbour is too near', () => {
  let calm = 0, all = 0; const full: number[] = [];
  for (let seed = 1; seed < 40; seed++) {
    const s = spec(seed), near = s.bodies.find(b => b.kind === 'planet'); if (!near) continue; const p = placeFor(s, 'planet', near.id)!; all++;
    if (!unsettled(s, edited(s, p.at(begin(s, p))))) calm++; else full.push(seed);
    expect(unsettled(s, edited(s, p.at(near.orbit!.a * 1.01))), String(seed)).toBe(true);
  }
  for (const seed of full) { const s = spec(seed), p = placeFor(s, 'planet', s.bodies.find(b => b.kind === 'planet')!.id)!, [lo, hi] = p.range!; for (let k = 0; k <= 600; k++) expect(unsettled(s, edited(s, p.at(lo * (hi / lo) ** (k / 600)))), `${seed} ${k}`).toBe(true); }
  expect(calm / all).toBeGreaterThan(.9);
});
it('refuses what cannot be: a second B, a moon of nothing, a taken place, nonsense from a link', () => {
  const s = spec(7), two = spec(7, 2), near = s.bodies.find(b => b.kind === 'planet')!.id;
  for (const e of [{ '+A': 'star' }, { '+C': 'star' }, { '+A99-a': 'moon' }, { ['+' + near]: 'planet' }, { '+A50': 'sun' }, { '+A~9': 'belt' }, { '+__proto__': 'planet' }, { '+': 'planet' }]) expect(edited(s, readEdits(e)), JSON.stringify(e)).toEqual(s);
  expect(placeFor(two, 'star', near)).toBeNull(); expect(edited(two, { '+B': 'star' }).bodies).toHaveLength(two.bodies.length);
  const out = edited(s, { '+B': 'star', 'AB.orbit.a': 1.5e14 }); expect(stars(out)).toHaveLength(2); expect(out.pairs[0]).toMatchObject({ id: 'AB', members: ['A', 'B'], orbit: { a: 1.5e14 } }); expect(trouble(out)).toEqual(trouble(s));
});

it('replays the allocated companion and additions around it by their saved kind', () => {
  const base = spec(7);
  const { system, unplaced } = applyEdits(base, { '+B#1#2': 'planet', '+B#1': 'star' });
  expect(unplaced).toEqual([]);
  expect(bodyOf(system, 'B#1')?.kind).toBe('star');
  expect(bodyOf(system, 'B#1#2')).toMatchObject({ kind: 'planet', about: 'B#1' });
  expect(system.pairs[0]?.members).toEqual(['A', 'B#1']);
});

it('replays an allocated planet around a native B without treating it as a star', () => {
  const { system, unplaced } = applyEdits(spec(7, 2), { '+B#1': 'planet' });
  expect(unplaced).toEqual([]);
  expect(bodyOf(system, 'B#1')).toMatchObject({ kind: 'planet', about: 'B' });
});

it('restores an added twin as a mutual orbit when the system is opened from saved edits', () => {
  const base = spec(7), primary = base.bodies.find(body => body.kind === 'planet')!;
  const place = placeFor(base, 'twin', primary.id)!;
  const withTwin = edited(base, readEdits(JSON.parse(JSON.stringify(place.at(begin(base, place))))));
  const pair = worldPairsAt(withTwin, 0n).find(pair => pair.secondaryId === place.id);
  expect(pair?.primaryId).toBe(primary.id);
  expect(pair?.primaryPositionM).toEqual(places(withTwin, 0n).get(primary.id));
  expect(pair?.primaryPositionM).not.toEqual(places(base, 0n).get(primary.id));
});
