/**
 * Materials without a list: seed and place in, row out. The same address gives the same row. Rock comes of what the ground there is made of,
 * its build of how that place works: molten and slow makes crystals, water makes beds, breaking makes loose pieces, frost makes ice.
 * Numbers are drawn between the bounds that hold for the named kinds, on a scale of factors, so nothing falls outside what a family can draw.
 * `between` walks from one material to another of the same family.
 */
import { GROWS } from './age';
import { FAMILIES, family } from './families/index';
import { mr, mh } from './laws';
import { SUBSTANCES, substance } from './surface/substances';
import { NONE, NO_ANSWERS, materialRow, type MaterialRow, type PlaceFacts } from '../../core/matter/types';

const isWater = (row: number) => /snow|ice/.test(SUBSTANCES[row]?.id ?? '');

export function material(seed: number, place: PlaceFacts): MaterialRow {
  // The place is part of the address: the same seed elsewhere is another material.
  const here = place.ground.reduce((h, g) => mh(h, g, 0, 900), mh(Math.round(place.kelvin), Math.round(20 * place.rainMm), Math.round(10 * place.gravity), 900));
  const id = mh(seed | 0, seed / 4294967296 | 0, here, 901);
  let k = 0;
  const u = () => mr(id, k++), from = (a: number, b: number) => a * (b / a) ** u(), some = (a: number, b: number) => a + (b - a) * u();
  const wet = Math.min(place.rainMm / 3, 1), frozen = place.kelvin < 271, low = Math.min(Math.max(9.81 / Math.max(place.gravity, 0.1), 0.4), 6) ** 0.3;
  const rocks = place.ground.filter(s => s < SUBSTANCES.length && !SUBSTANCES[s]!.metal && !isWater(s)), ground = rocks.length ? rocks : [substance('basalt')];
  const pick = () => ground[Math.min(Math.floor(u() ** 1.6 * ground.length), ground.length - 1)]!;
  /** Up to n substances of the place, the first the most. */
  const mix = (n: number): { sub: number[]; share: number[] } => { const sub = [pick()]; for (let i = 0; i < 4 * n && sub.length < Math.min(n, ground.length); i++) { const s = pick(); if (!sub.includes(s)) sub.push(s); } return { sub, share: sub.map((_, i) => some(0.4, 1) / (1 + 0.5 * i)) }; };
  // Lichen wants rain and mild air; dust wants neither.
  const life = !frozen && place.kelvin < 315 && wet > 0.1 && u() < 0.7, film = life ? (['grey lichen', 'orange lichen', 'moss coat'] as const)[Math.floor(u() * (wet > 0.6 ? 3 : 2))]! : 'dirt';
  const coat = life ? { film: substance(film), filmUm: film === 'moss coat' ? 4000 : 400, flags: GROWS, answers: { ...NO_ANSWERS, life: some(0.1, 0.6) } } : { film: substance(film), filmUm: 80, flags: 0, answers: { ...NO_ANSWERS, wind: some(0.05, 0.4) * (1 - 0.7 * wet) } };
  const row = (name: string, m: { sub: number[]; share: number[] }, more: Partial<MaterialRow>, last = NONE): MaterialRow => {
    const sub = [0, 1, 2, 3].map(i => i === 3 && last !== NONE ? last : m.sub[i] ?? NONE) as [number, number, number, number];
    return materialRow({ family: family(name), seed: mh(id, 7, 0, 902), sub, share: sub.map((s, i) => s === NONE || i === 3 && last !== NONE ? 0 : m.share[i] ?? 0) as [number, number, number, number], ...coat, ...more });
  };
  const x = u();
  if (frozen && wet > 0.02 && x < 0.45) {
    const snow = { sub: [substance('fine snow'), substance('old snow')], share: [some(0.2, 1), some(0, 1)] };
    return x < 0.2 ? row('crystal', snow, { rough: 0.6, reliefM: from(0.006, 0.03), piece: { length: from(3e-4, 3e-3), height: 0, depth: 0, joint: 0 }, own: [0, 0.001, some(0.3, 0.6), 0.03, from(0.4, 2)] })
      : row('ice', { sub: [substance('clear ice'), substance('bubbly ice'), substance('old snow')], share: [1, 0, 0] }, { rough: from(0.05, 0.2), reliefM: from(0.003, 0.012), own: [some(0.1, 0.9), from(0.1, 1.5), from(0.2, 1.5), from(0.001, 0.005), some(0, 0.5), from(0.2, 1), from(0.3, 1.5), from(0.1, 2)] });
  }
  if (x < 0.62 - 0.1 * wet) {
    const size = from(1.2e-3, 0.02);
    return row('crystal', mix(4), { rough: some(0.35, 0.75), reliefM: from(0.006, 0.02), piece: { length: size, height: 0, depth: 0, joint: 0 }, own: [u() < 0.4 ? some(0.02, 0.25) : 0, size * from(2.5, 8), some(0.05, 0.25), some(0.03, 0.15), from(0.2, 1.2)] });
  }
  if (x < 0.62 + 0.15 * wet) return row('layered', mix(4), { rough: some(0.6, 0.9), reliefM: from(0.006, 0.016), piece: { length: 0, height: from(0.02, 0.7), depth: 0, joint: 0 }, own: [u() ** 2 * 0.8, some(0, 6.28), from(0.004, 0.04), some(0.05, 0.25), from(0.003, 0.08), from(0.006, 0.06), some(0, 0.2), from(0.15, 0.6), some(0.1, 0.6)] });
  // Water rounds pieces; a weak pull leaves larger ones lying.
  const size = from(0.01, 0.4) * low, round = Math.min(wet * some(0.5, 1.3), 1), dunes = u() < 0.25 * (1 - wet) + 0.05;
  return row('grains', mix(3), { rough: some(0.45, 0.85), reliefM: from(0.003, 0.02), piece: { length: size, height: size * some(0.25, 0.5), depth: size, joint: 0 }, own: [some(0.3, 0.5), round, dunes ? some(0.02, 0.2) : some(0.5, 1), some(0.1, 0.35), dunes ? from(0.08, 0.6) : 0, dunes ? from(0.004, 0.03) : 0, from(0.02, 0.3)] }, pick());
}

/** The material a share t of the way from a to b. One family only: there is no believable half of a brick and a leaf. */
export function between(a: MaterialRow, b: MaterialRow, t: number): MaterialRow {
  if (a.family !== b.family) throw new Error(`No way from ${FAMILIES[a.family]?.id} to ${FAMILIES[b.family]?.id}`);
  if (t <= 0) return a;
  if (t >= 1) return b;
  const near = t < 0.5 ? a : b, step = (x: number, y: number) => x > 0 && y > 0 ? x * (y / x) ** t : x + (y - x) * t;
  // Slot by slot where the substance is the same; else the nearer one's, with the share that goes on.
  const share = near.share.map((_, i) => near.sub[i] === NONE ? 0 : a.share[i]! + (b.share[i]! - a.share[i]!) * t) as [number, number, number, number];
  const film = a.film === b.film ? { film: a.film, filmUm: step(a.filmUm, b.filmUm) } : { film: near.film, filmUm: near.filmUm };
  return { ...near, share: share.some(x => x > 0) ? share : near.share, ...film, rough: step(a.rough, b.rough), reliefM: step(a.reliefM, b.reliefM),
    piece: { length: step(a.piece.length, b.piece.length), height: step(a.piece.height, b.piece.height), depth: step(a.piece.depth, b.piece.depth), joint: step(a.piece.joint, b.piece.joint) },
    answers: Object.fromEntries(Object.keys(a.answers).map(k => [k, step(a.answers[k as 'heat'], b.answers[k as 'heat'])])) as unknown as MaterialRow['answers'], own: Array.from({ length: Math.max(a.own.length, b.own.length) }, (_, i) => step(a.own[i] ?? 0, b.own[i] ?? 0)) };
}
