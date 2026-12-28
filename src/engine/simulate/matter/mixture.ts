import { type Answers, type MaterialRow, materialRow, NONE, NO_ANSWERS } from '../../../core/physics/matter/types';
import { family } from './families/index';
import { GROWS } from './age';
import { substance } from '../../../core/physics/matter/substances/index';

type Mix = readonly [string, number][];
interface Made {
  of: Mix; rough: number; relief?: number; form?: number; piece?: readonly [length: number, height: number, depth: number, joint: number];
  film?: readonly [string, number]; answers?: Partial<Answers>; own: readonly number[];
}
const GROWING = new Set(['rust', 'grey lichen', 'orange lichen', 'moss coat']);
export function made(id: string, m: Made, seed = 1): MaterialRow {
  const four = <T>(f: (i: number) => T) => [f(0), f(1), f(2), f(3)] as [T, T, T, T], [length, height, depth, joint] = m.piece ?? [0, 0, 0, 0];
  return materialRow({ family: family(id), form: m.form ?? 0, flags: m.film && GROWING.has(m.film[0]) ? GROWS : 0,
    seed, sub: four(i => m.of[i] && m.of[i][0] !== '' ? substance(m.of[i][0]) : NONE), share: four(i => m.of[i]?.[1] ?? 0), rough: m.rough, reliefM: m.relief ?? 0,
    piece: { length, height, depth, joint }, film: m.film ? substance(m.film[0]) : NONE, filmUm: m.film?.[1] ?? 0, answers: { ...NO_ANSWERS, ...m.answers }, own: m.own });
}
