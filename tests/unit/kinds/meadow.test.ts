/** The meadow of living-ground as a place in the engine, beside numbers from the old maker's own run. */
import { afterEach, expect, it } from 'vitest';
import { fieldsWith, groundOfCell, worldFor } from '../../../src/engine/fields/near';
import type { AnyKind, Item } from '../../../src/engine/kind';
import { cellsRound, placeContext, settingsOf } from '../../../src/engine/place';
import { inFrame, turnBy } from '../../../src/engine/stand';
import { LivingPlace, livingPlace } from '../../../src/flora/sites/places';
import { fern } from '../../../src/kinds/fern/index';
import { herb } from '../../../src/kinds/herb/index';
import { tree } from '../../../src/kinds/tree/index';
import { faceOf } from '../../../src/photometric/body/land/cube';
import { onPlace } from '../../../src/photometric/body/land/placed';
import type { Land } from '../../../src/photometric/body/land/relief';
import old from './meadow.old.json';

afterEach(() => new Promise(r => setTimeout(r, 0)));
const EYE = [-138.80956745728835, -50.19728534051604] as const, meadow = livingPlace('meadow');
const R = 6.4e6, land: Land = { seed: 4, gravity: 9.8, oldestGyr: 3.85, place: { maker: 'meadow', at: [0, -0.3085, -0.61244], heading: 0.7 } };

it('grows the old maker\'s trees and bushes, each in its place, whatever box is asked for', () => {
  const now = [...meadow.trees(-120, -120, 120, 120)], parts = [[-120, -120, 0, 0], [0, -120, 120, 0], [-120, 0, 0, 120], [0, 0, 120, 120]].flatMap(b => [...new LivingPlace('meadow').trees(...b as [number, number, number, number])]);
  expect(parts.length).toBe(now.length); let same = 0;
  for (const [name, x, y, age, id] of old.stems) if (now.some(t => t.stem.id === id && t.stem.S.name === name && Math.hypot(t.x + EYE[0] - (x as number), t.y + EYE[1] - (y as number)) < 1e-3 && Math.abs(t.stem.age - (age as number)) < 1e-4)) same++;
  expect(same).toBe(old.stems.length);
  // The bough that hangs into the picture: a hazel 3.4 m off, grown for its own spot.
  const near = now.reduce((a, b) => Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y) ? b : a); expect(near.stem.S.name).toBe('hazel'); expect(Math.hypot(near.x, near.y)).toBeCloseTo(3.426, 2); expect(near.E.seed).toBe(4060446055 % 100003); expect(near.size).toBe(1);
}, 60000);
it('has the old ground, height and colour', () => {
  let same = 0;
  // Its mesh is too coarse for the small bumps past some 30 m. It counted the shade of the trees on squares that began under its eye, not on whole metres: colours differ a little at the rim of a crown.
  for (const [x, y, z, r, g, b] of old.ground as number[][]) { const X = x! - EYE[0], Y = y! - EYE[1], q = meadow.ground(X, Y, 0.01), off = Math.max(...[r, g, b].map((c, i) => Math.abs(q.sent[i]! - c!))); if (Math.hypot(X, Y) < 25) expect(q.z).toBeCloseTo(z!, 3); else expect(Math.abs(q.z - z!)).toBeLessThan(0.1); expect(off).toBeLessThan(0.02); if (off < 0.001) same++; }
  expect(same / old.ground.length).toBeGreaterThan(0.9);
});
it('sows the old small plants, one by one', () => {
  const now = [...meadow.plants(0, 0, -3, -3, 3, 3)];
  for (const [x, y, z, size] of old.sward) { const s = now.find(p => Math.hypot(p.x + EYE[0] - x!, p.y + EYE[1] - y!) < 1e-3)!; expect(s, `${x}, ${y}`).toBeDefined(); expect(s.z).toBeCloseTo(z!, 3); expect(s.size).toBeCloseTo(size!, 3); }
  meadow.herbs.forEach((id, q) => [[0, 9], [9, 26]].forEach(([from, to], band) => {
    let n = 0; for (const p of meadow.plants(q, band, -to!, -to!, to!, to!)) { const r = Math.hypot(p.x, p.y); if (r >= from! && r < to!) n++; }
    const was = (old.counts as Record<string, number[]>)[id]![band]!; expect(Math.abs(n - was), `${id} ${band}: ${n} for ${was}`).toBeLessThanOrEqual(2 + 0.01 * was);
  }));
}, 120000);

const lie = worldFor(land, R).placed!.lie, zero = worldFor(land, R).placed!.level;
const ground = { body: 'b', frame: 'f', radiusM: R, gravity: 9.8, seed: 4, land, eyeM: lie.mid.map(x => x * (R + zero + 1)) as [number, number, number] };
const itemsOf = (k: AnyKind, layer: number, reach: number, chosen = {}) => cellsRound(ground, k.place!.layers[layer]!.cellM, reach).flatMap(c => { const cell = { ...c, layer }; return [...k.place!.items(placeContext(k, cell, ground, fieldsWith([k], groundOfCell(land, R, cell)), settingsOf(k, chosen)), cell)] as Item<any, any>[]; });
const onIt = (p: readonly number[]) => { const l = Math.hypot(...p), q = onPlace(lie, p.map(x => x / l) as [number, number, number], R); return { ...q, z: l - R - zero }; };
it('puts them down once in the engine, on the ground, and none of the engine\'s own among them', () => {
  const beds = itemsOf(herb, 2, 6, { amount: 1 }), at = beds.flatMap(b => b.pieces!.map((h: { at: [number, number, number] }) => { const v = inFrame(b.place.turn, h.at); return onIt(b.place.offset.map((x, i) => x + v[i]!)); }));
  const mine = at.filter(p => Math.hypot(p.x, p.y) < 5), theirs = meadow.herbs.flatMap((_, q) => [...meadow.plants(q, 0, -5, -5, 5, 5)]).filter(p => Math.hypot(p.x, p.y) < 5);
  expect(mine.length).toBe(theirs.length); expect(new Set(mine.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size).toBeGreaterThan(0.999 * mine.length);
  for (const p of mine.slice(0, 200)) expect(Math.abs(p.z - meadow.base(p.x, p.y))).toBeLessThan(0.01);
  // The way a plant grows is the way up, leaned with the slope by half.
  for (const b of beds.slice(0, 5)) for (const h of b.pieces!.slice(0, 20) as { turn: [number, number, number, number] }[]) expect(turnBy(h.turn, [0, 0, 1])[2]).toBeGreaterThan(0.9);
  expect(itemsOf(herb, 0, 10, { amount: 1 })).toEqual([]); expect(itemsOf(fern, 0, 10)).toEqual([]);
}, 120000);
it('stands its trees in the engine where the maker has them', () => {
  const trees = itemsOf(tree, 0, 20), at = trees.map(t => ({ ...onIt(t.place.offset), t })), theirs = [...meadow.trees(-20, -20, 20, 20)];
  expect(theirs.length).toBeGreaterThan(3);
  for (const s of theirs) { const f = at.filter(p => Math.hypot(p.x - s.x, p.y - s.y) < 0.01); expect(f.length).toBe(1); expect(f[0]!.t.data.form.species).toBe(s.stem.S.name); expect(Math.abs(f[0]!.z - s.z)).toBeLessThan(0.01); }
  expect(faceOf([...lie.mid]).face).toBe(0);
}, 200000);
