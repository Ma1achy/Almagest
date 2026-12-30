import { betweenPatterns, patterned } from './patterns';
import { LOOSE_GRAINS } from './families/grains';
import { broken, failed, succeeded, type Result } from '../../../core/result';
import { KINDS } from './kinds';
import { blockSpacingM, exposureForms } from './mixture';
import { GROWS } from './age';
import { FAMILIES, family } from './families/index';
import { materialRandom, materialHash } from './laws';
import { SUBSTANCES } from '../../../core/physics/matter/substances/index';
import { NONE, NO_ANSWERS, materialRow, type MaterialRow, type PlaceFacts } from '../../../core/physics/matter/types';

export type GroundMaterialFault =
  | { readonly kind: 'unknown-ground-substance'; readonly row: number }
  | { readonly kind: 'no-rock-substances'; readonly rows: readonly number[] };

export function material(seed: number, place: PlaceFacts): Result<MaterialRow, GroundMaterialFault> {
  const ground: number[] = [];
  for (const row of place.ground) {
    const entry = SUBSTANCES[row];
    if (!entry) return failed({ kind: 'unknown-ground-substance', row });
    if (place.groundShares || !entry.metal) ground.push(row);
  }
  if (place.deposit && !SUBSTANCES[place.deposit.row]) return failed({ kind: 'unknown-ground-substance', row: place.deposit.row });
  if (place.iceThicknessM && place.iceThicknessM > 0) {
    const row = KINDS.ice(seed);
    const own = [...row.own];
    own[4] = place.snowCover ?? 0;
    own[7] = place.iceThicknessM;
    return succeeded({ ...row, own, film: NONE, filmUm: 0, answers: NO_ANSWERS });
  }
  if (place.snowCover === 1) return succeeded({ ...KINDS.snow(seed), film: NONE, filmUm: 0, answers: NO_ANSWERS });
  if (ground.length === 0) return failed({ kind: 'no-rock-substances', rows: place.ground });
  const row = shapeMaterial(seed, place, ground);
  const design = row.family === family('grains') ? 'regolith' : row.family === family('layered') ? 'sediment' : 'bedrock';
  return succeeded(patterned({ ...row, rough: place.roughness ?? row.rough }, design));
}

function shapeMaterial(seed: number, place: PlaceFacts, ground: readonly number[]): MaterialRow {
  const here = ground.reduce((hash, row) => materialHash(hash, row, 0, 900), 0);
  const id = materialHash(seed | 0, seed / 4294967296 | 0, here, 901);
  let k = 0;
  const u = () => materialRandom(id, k++), from = (a: number, b: number) => a * (b / a) ** u(), some = (a: number, b: number) => a + (b - a) * u();
  const wet = place.wet ?? Math.min(place.rainMm / 3, 1), low = Math.min(Math.max(9.81 / Math.max(place.gravity, 0.1), 0.4), 6) ** 0.3;
  const pick = () => ground[Math.min(Math.floor(u() ** 1.6 * ground.length), ground.length - 1)]!;
  const mix = (n: number) => {
    if (place.groundShares) return { sub: ground.slice(0, n), share: place.groundShares.slice(0, n) };
    const sub = [pick()];
    for (let i = 0; i < 4 * n && sub.length < Math.min(n, ground.length); i++) {
      const next = pick();
      if (!sub.includes(next)) sub.push(next);
    }
    return { sub, share: sub.map((_, i) => some(0.4, 1) / (1 + 0.5 * i)) };
  };
  const deposit = place.deposit;
  const coat = deposit && {
    film: deposit.row, filmUm: deposit.thicknessUm, flags: deposit.living ? GROWS : exposureForms.sediment,
    answers: { ...NO_ANSWERS, [deposit.living ? 'life' : 'time']: deposit.share },
  };
  const row = (name: string, m: { sub: number[]; share: number[] }, more: Partial<MaterialRow>, last = NONE): MaterialRow => {
    const sub = [0, 1, 2, 3].map(i => i === 3 && last !== NONE ? last : m.sub[i] ?? NONE) as [number, number, number, number];
    return materialRow({ family: family(name), seed: materialHash(id, 7, 0, 902), sub, share: sub.map((s, i) => s === NONE || i === 3 && last !== NONE ? 0 : m.share[i] ?? 0) as [number, number, number, number], ...coat, ...more });
  };
  const x = u();
  const measured = place.groundShares !== undefined;
  if (!place.sediment && (measured ? !place.loose : x < 0.62 - 0.1 * wet)) {
    const size = place.grainM ?? from(1.2e-3, 0.02);
    return row('crystal', mix(4), { rough: some(0.35, 0.75), reliefM: from(0.006, 0.02), piece: { length: size, height: 0, depth: 0, joint: blockSpacingM }, own: [!measured && ground.length > 1 && u() < 0.4 ? some(0.02, 0.25) : 0, size * from(2.5, 8), some(0.05, 0.25), some(0.03, 0.15), from(0.2, 1.2)] });
  }
  if (place.sediment || !measured && x < 0.62 + 0.15 * wet) return row('layered', mix(4), { rough: some(0.6, 0.9), reliefM: from(0.006, 0.016), piece: { length: 0, height: from(0.02, 0.7), depth: 0, joint: 0 }, own: [u() ** 2 * 0.8, some(0, 6.28), from(0.004, 0.04), some(0.05, 0.25), from(0.003, 0.08), from(0.006, 0.06), some(0, 0.2), from(0.15, 0.6), some(0.1, 0.6)] });
  const size = place.grainM ?? from(0.01, 0.4) * low, round = measured ? some(0, 1) : Math.min(wet * some(0.5, 1.3), 1), dunes = !measured && u() < 0.25 * (1 - wet) + 0.05;
  return row('grains', mix(measured ? LOOSE_GRAINS : 3), { form: measured ? LOOSE_GRAINS : 0, rough: some(0.45, 0.85), reliefM: from(0.003, 0.02), piece: { length: size, height: size * some(0.25, 0.5), depth: size, joint: 0 }, own: [some(0.3, 0.5), round, dunes ? some(0.02, 0.2) : some(0.5, 1), some(0.1, 0.35), dunes ? from(0.08, 0.6) : 0, dunes ? from(0.004, 0.03) : 0, from(0.02, 0.3)] }, measured ? NONE : pick());
}

export function between(a: MaterialRow, b: MaterialRow, t: number): MaterialRow {
  if (a.family !== b.family) broken(`No way from ${FAMILIES[a.family]?.id} to ${FAMILIES[b.family]?.id}`);
  if (t <= 0) return a;
  if (t >= 1) return b;
  const near = t < 0.5 ? a : b, step = (x: number, y: number) => x > 0 && y > 0 ? x * (y / x) ** t : x + (y - x) * t;
  const share = near.share.map((_, i) => near.sub[i] === NONE ? 0 : a.share[i]! + (b.share[i]! - a.share[i]!) * t) as [number, number, number, number];
  const film = a.film === b.film ? { film: a.film, filmUm: step(a.filmUm, b.filmUm) } : { film: near.film, filmUm: near.filmUm };
  const answers = { ...a.answers };
  for (const key of Object.keys(answers) as (keyof typeof answers)[]) answers[key] = step(a.answers[key], b.answers[key]);
  return { ...near, ...betweenPatterns(a, b, t), share: share.some(x => x > 0) ? share : near.share, ...film, rough: step(a.rough, b.rough), reliefM: step(a.reliefM, b.reliefM),
    piece: { length: step(a.piece.length, b.piece.length), height: step(a.piece.height, b.piece.height), depth: step(a.piece.depth, b.piece.depth), joint: step(a.piece.joint, b.piece.joint) },
    answers, own: Array.from({ length: Math.max(a.own.length, b.own.length) }, (_, i) => step(a.own[i] ?? 0, b.own[i] ?? 0)) };
}
