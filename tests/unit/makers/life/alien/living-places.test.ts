import { afterEach, expect, it } from 'vitest';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import type { Item } from '../../../../../src/makers/shared/records/things';
import { cellsRound, placeContext, settingsOf } from '../../../../../src/engine/run/things/place';
import { inFrame, turnBy } from '../../../../../src/core/physics/frames/stand';
import { CORNER } from '../../../../../src/makers/life/flora/pack';
import { TALL_GRASSES } from '../../../../../src/makers/life/flora/herbs/grasses';
import { livingPlace } from '../../../../../src/makers/life/flora/sites/all';
import { LivingPlace } from '../../../../../src/makers/life/flora/sites/places';
import { fern } from '../../../../../src/kinds/life/fern/index';
import { herb } from '../../../../../src/kinds/life/herb/index';
import { tree } from '../../../../../src/kinds/life/tree/index';
import { STORE, faceOf } from '../../../../../src/core/math/geometry/cube';
import { waterCode } from '../../../../../src/makers/land/planet-sites/made/placed';
import { onPlace } from '../../../../../src/makers/land/planet-sites/site-place';
import { world, type Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import autumn from '../flora/autumn-wood.reference.json';
import bog from '../flora/bog.reference.json';
import mangrove from '../flora/mangrove.reference.json';
import old from '../flora/meadow.reference.json';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { WORLDS, type Planet } from '../../../../../src/makers/land/planet-sites/living/record';
import { SUBSTANCES } from '../../../../../src/core/physics/matter/substances/index';
import { formOf, leaves, timber, type FormKey } from '../../../../../src/engine/simulate/life/tree/form';
import { PLANT, type PlantId } from '../../../../../src/makers/life/flora/herbs/records';

afterEach(() => new Promise(r => setTimeout(r, 0)));
const EYE = [-138.80956745728835, -50.19728534051604] as const, meadow = livingPlace('meadow');
const R = 6.4e6, land: Land = { seed: 4, gravity: 9.8, oldestGyr: 3.85, place: { maker: 'meadow', at: [0, -0.3085, -0.61244], heading: 0.7 } };

it('grows the old maker\'s trees and bushes, each in its place, whatever box is asked for', () => {
  const now = [...meadow.trees(-120, -120, 120, 120)], parts = [[-120, -120, 0, 0], [0, -120, 120, 0], [-120, 0, 0, 120], [0, 0, 120, 120]].flatMap(b => [...new LivingPlace('meadow').trees(...b as [number, number, number, number])]);
  expect(parts.length).toBe(now.length); let same = 0;
  for (const [name, x, y, age, id] of old.stems) if (now.some(t => t.stem.id === id && t.stem.S.name === name && Math.hypot(t.x + EYE[0] - (x as number), t.y + EYE[1] - (y as number)) < 1e-3 && Math.abs(t.stem.age - (age as number)) < 1e-4)) same++;
  expect(same).toBe(old.stems.length);
  const near = now.reduce((a, b) => Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y) ? b : a); expect(near.stem.S.name).toBe('hazel'); expect(Math.hypot(near.x, near.y)).toBeCloseTo(3.426, 2); expect(near.E.seed).toBe(4060446055 % 100003); expect(near.size).toBe(1);
});
it('has the old ground, height and colour', () => {
  let same = 0;
  for (const [x, y, z, r, g, b] of old.ground as number[][]) { const X = x! - EYE[0], Y = y! - EYE[1], q = meadow.ground(X, Y, 0.01), off = Math.max(...[r, g, b].map((c, i) => Math.abs(q.sent[i]! - c!))); if (Math.hypot(X, Y) < 25) expect(q.z).toBeCloseTo(z!, 3); else expect(Math.abs(q.z - z!)).toBeLessThan(0.1); expect(off).toBeLessThan(0.02); if (off < 0.001) same++; }
  expect(same / old.ground.length).toBeGreaterThan(0.9);
});
it('sows the old small plants, one by one', () => {
  const now = [...meadow.plants(0, 0, -3, -3, 3, 3)];
  for (const [x, y, z, size] of old.sward) { const s = now.find(p => Math.hypot(p.x + EYE[0] - x!, p.y + EYE[1] - y!) < 1e-3)!; expect(s, `${x}, ${y}`).toBeDefined(); expect(s.z).toBeCloseTo(z!, 3); expect(s.size).toBeCloseTo(size!, 3); }
  const counts = old.counts as Record<string, number[]>;
  meadow.herbs.forEach((id, q) => [[0, 9], [9, 26]].forEach(([from, to], band) => {
    // source: 9775ead23, the tall grasses were sown into the meadows after the old pictures
    if (id in TALL_GRASSES && !counts[id]) return;
    let n = 0; for (const p of meadow.plants(q, band, -to!, -to!, to!, to!)) { const r = Math.hypot(p.x, p.y); if (r >= from! && r < to!) n++; }
    const was = counts[id]![band]!; expect(Math.abs(n - was), `${id} ${band}: ${n} for ${was}`).toBeLessThanOrEqual(2 + 0.01 * was);
  }));
});

const lie = worldFor(land, R).placed!.lie, zero = worldFor(land, R).placed!.level;
const ground = { body: 'b', frame: 'f', radiusM: R, gravity: 9.8, seed: 4, land, eyeM: lie.mid.map(x => x * (R + 1)) as [number, number, number] };
const itemsOf = <R = unknown, P = unknown>(k: AnyKind, layer: number, reach: number, chosen = {}): Item<R, P>[] => cellsRound(ground, k.place!.layers[layer]!.cellM, reach).flatMap(c => { const cell = { ...c, layer }; return [...k.place!.items(placeContext(k, cell, ground, fieldsWith([k], groundOfCell(land, R, cell)), settingsOf(k, chosen)), cell)] as Item<R, P>[]; });
const onIt = (p: readonly number[]) => { const l = Math.hypot(...p), q = onPlace(lie, p.map(x => x / l) as [number, number, number], R); return { ...q, z: l - R - zero }; };
it('puts them down once in the engine, on the ground, and none of the engine\'s own among them', () => {
  const beds = itemsOf<unknown, { at: [number, number, number]; turn: [number, number, number, number] }>(herb, 2, 6, { amount: 1 }), at = beds.flatMap(b => b.pieces!.map(h => { const v = inFrame(b.place.turn, h.at); return onIt(b.place.offset.map((x, i) => x + v[i]!)); }));
  const mine = at.filter(p => Math.hypot(p.x, p.y) < 5), theirs = meadow.herbs.flatMap((_, q) => [...meadow.plants(q, 0, -5, -5, 5, 5)]).filter(p => Math.hypot(p.x, p.y) < 5);
  expect(mine.length).toBe(theirs.length); expect(new Set(mine.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size).toBeGreaterThan(0.999 * mine.length);
  for (const p of mine.slice(0, 200)) expect(Math.abs(p.z - meadow.base(p.x, p.y))).toBeLessThan(0.01);
  for (const b of beds.slice(0, 5)) for (const h of b.pieces!.slice(0, 20)) expect(turnBy(h.turn, [0, 0, 1])[2]).toBeGreaterThan(0.9);
  expect(itemsOf(herb, 0, 10, { amount: 1 })).toEqual([]); expect(itemsOf(fern, 0, 10)).toEqual([]);
});
it('stands its trees in the engine where the maker has them', () => {
  const trees = itemsOf<{ form: { species: string } }>(tree, 0, 20), at = trees.map(t => ({ ...onIt(t.place.offset), t })), theirs = [...meadow.trees(-20, -20, 20, 20)];
  expect(theirs.length).toBeGreaterThan(3);
  for (const s of theirs) { const f = at.filter(p => Math.hypot(p.x - s.x, p.y - s.y) < 0.01); expect(f.length).toBe(1); expect(f[0]!.t.data.form.species).toBe(s.stem.S.name); expect(Math.abs(f[0]!.z - s.z)).toBeLessThan(0.01); }
  expect(faceOf([...lie.mid]).face).toBe(0);
});

const wood = livingPlace('autumn wood');
it('grows the old autumn wood, with its colours, litter and logs', () => {
  const now = [...wood.trees(-60, -60, 60, 60)], asked = autumn.stems.filter(s => Math.max(Math.abs(s[1] as number), Math.abs(s[2] as number)) < 59);
  expect(asked.length).toBeGreaterThan(60); for (const [name, x, y, , id] of asked) expect(now.some(t => t.stem.id === id && t.stem.S.name === name && Math.hypot(t.x - (x as number), t.y - (y as number)) < 1e-3), `${name} ${x}, ${y}`).toBe(true);
  const names = new Set(SUBSTANCES.map(s => s.id)); for (const t of now) if (t.look!.autumn) expect(names.has(`tree ${t.stem.S.name} leaf, ${8 * t.look!.autumn} of 8`), t.stem.S.name).toBe(true);
  for (const id of [...wood.herbs, ...wood.sheds.map(t => `fallen-${t}`)]) for (const s of PLANT[id as PlantId].slots) for (const of of [s.of, s.gone, s.autumn, s.autumnGone]) if (of) expect(names.has(of), of).toBe(true);
  expect(PLANT.bracken.slots[0]!.autumn).toBeDefined();
  const parts = [[-10, -10, 0, 10], [0, -10, 10, 10]].flatMap(b => [...wood.litter(...b as [number, number, number, number])]); expect(parts.length).toBe([...wood.litter(-10, -10, 10, 10)].length); expect(parts.length).toBeGreaterThan(150);
});
it('makes logs that lie on the ground and are whole, dead trees, and crowns with some leaves gone', () => {
  const g = [...wood.logs(-40, -40, 40, 40)].reduce((a, b) => b.log.r > a.log.r ? b : a), key: FormKey = { species: g.species, stand: 0, g: 10, log: g.log }, f = formOf(key), { index, words } = timber(key, 5), at = new Float32Array(words.buffer); expect(f.bunches.length).toBe(0);
  const p = (i: number) => [0, 1, 2].map(k => at[CORNER * index[i]! + k]!) as [number, number, number]; let V = 0; const sides = new Map<string, number>(), name = (q: number[]) => q.map(x => Math.round(x * 2e4)).join();
  for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [p(i), p(i + 1), p(i + 2)]; V += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (const [u, v] of [[a, b], [b, c], [c, a]]) { const n = name(u!), m = name(v!), k = n < m ? `${n}|${m}` : `${m}|${n}`; sides.set(k, (sides.get(k) ?? 0) + (n < m ? 1 : -1)); } }
  expect([...sides.values()].filter(n => n).length).toBeLessThan(0.01 * sides.size); expect(V / (Math.PI * g.log.r ** 2 * g.log.L * 0.73)).toBeGreaterThan(0.85); expect(V / (Math.PI * g.log.r ** 2 * g.log.L * 0.73)).toBeLessThan(1.2);
  const oak: FormKey = { species: 'oak', stand: 0, g: 10, as: { age: 0.45, seed: 7, crowd: 0.8 } }; expect(leaves({ ...oak, bare: 0.5 }, 6).words.length).toBeLessThan(leaves(oak, 6).words.length);
  const dead = formOf({ ...oak, as: { ...oak.as!, snag: true } }); expect(dead.bunches.length).toBe(0); expect(dead.reachM).toBeGreaterThan(2);
});

it('grows the old mangrove, whose creek the pages of a living planet hold as water and a dry world as a bed', () => {
  const place = livingPlace('mangrove'), all = [...place.trees(-60, -60, 60, 60)];
  for (const [x, y, age, id] of mangrove.stems) expect(all.some(t => t.stem.id === id && Math.hypot(t.x + 1 - x!, t.y - 6 - y!) < 1e-3 && Math.abs(t.stem.age - age!) < 1e-4), `${x}, ${y}`).toBe(true);
  for (const [x, y, z] of mangrove.ground) expect(place.ground(x! - 1, y! + 6, 0.05).z).toBeCloseTo(z!, 3);
  const at: [number, number, number] = [0, -0.3085, -0.61244], pages = [{ seed: 11, gravity: 9.6, oldestGyr: 3.9, planet: WORLDS.wet as Planet }, { seed: 4, gravity: 3.71, oldestGyr: 3.85 }].map(l => {
    const w = world({ ...l, place: { maker: 'mangrove', at, heading: 0 } } as Land, R), level = 20, page = makePage(w, 0, level, ...[at[1], at[2]].map(u => Math.floor((u + 1) / 2 * 2 ** level)) as [number, number]); return { page, zero: w.placed!.level };
  });
  const [wet, dry] = pages, water = Array.from({ length: STORE * STORE }, (_, k) => wet!.page.state[4 * k + 2]!), covered = water.map((x, k) => [x, k]).filter(x => x[0]! >= 128);
  expect(covered.length).toBeGreaterThan(100); for (const [, k] of covered) expect(Math.abs(wet!.page.midM + wet!.page.height[2 * k!]! - wet!.zero)).toBeLessThan(0.02);
  expect(Math.max(...Array.from({ length: STORE * STORE }, (_, k) => dry!.page.state[4 * k + 2]!))).toBe(0); expect(Math.min(...Array.from({ length: STORE * STORE }, (_, k) => dry!.page.midM + dry!.page.height[2 * k]! - dry!.zero))).toBeLessThan(-0.8);
  expect(waterCode(0)).toBe(0); expect(waterCode(1)).toBeGreaterThan(0.5); expect(waterCode(1)).toBeLessThan(waterCode(3));
});

it('grows the old bog: its pools, its few thin trees, and cotton grass round them', () => {
  const place = livingPlace('bog'), all = [...place.trees(-60, -60, 60, 60)];
  for (const [x, y, age, id] of bog.stems) if (Math.hypot(x!, y!) > 2) expect(all.some(t => t.stem.id === id && Math.hypot(t.x - x!, t.y - y!) < 1e-3 && Math.abs(t.stem.age - age!) < 1e-4), `${x}, ${y}`).toBe(true);
  for (const [x, y, z] of bog.ground) expect(place.ground(x!, y!, 0.05).z).toBeCloseTo(z!, 3);
  const count = (id: string) => [...place.plants(place.herbs.indexOf(id), 0, -12, -12, 12, 12)].length;
  console.log(place.herbs.map(id => `${id} ${count(id)}`).join(', '), 'trees', all.length);
  expect(count('cottongrass')).toBeGreaterThan(100); expect(count('sphagnum')).toBeGreaterThan(300);
  const wet = Array.from({ length: 900 }, (_, i) => place.deep(-15 + i % 30, -15 + Math.floor(i / 30))).filter(d => d > 0).length / 900;
  expect(wet).toBeGreaterThan(0.1); expect(wet).toBeLessThan(0.6);
});
