import { type Answers, type MaterialRow, materialRow, NONE, NO_ANSWERS } from '../../../core/physics/matter/types';
import { family } from './families/index';
import { GROWS } from './age';
import { substance } from '../../../core/physics/matter/substances/index';

// source: rock-look/scenes.ts GCUT, mean spacing of primary joints in the block design
export const blockSpacingM = 1.1;

type Mix = readonly [string, number][];
export const exposureForms = { veins: 2, sorted: 4, drifted: 8, brushed: 16, sediment: 32, columnar: 64, detached: 128, shoots: 256 } as const;
interface Made {
  exposure?: keyof typeof exposureForms;
  of: Mix; rough: number; relief?: number; form?: number; piece?: readonly [length: number, height: number, depth: number, joint: number];
  film?: readonly [string, number]; answers?: Partial<Answers>; own: readonly number[];
}
const GROWING = new Set(['rust', 'grey lichen', 'orange lichen', 'moss coat']);
export function made(id: string, m: Made, seed = 1): MaterialRow {
  const four = <T>(f: (i: number) => T) => [f(0), f(1), f(2), f(3)] as [T, T, T, T], [length, height, depth, joint] = m.piece ?? [0, 0, 0, 0];
  return materialRow({ family: family(id), form: m.form ?? 0, flags: (m.film && GROWING.has(m.film[0]) ? GROWS : 0) | (m.exposure ? exposureForms[m.exposure] : 0),
    seed, sub: four(i => m.of[i] && m.of[i][0] !== '' ? substance(m.of[i][0]) : NONE), share: four(i => m.of[i]?.[1] ?? 0), rough: m.rough, reliefM: m.relief ?? 0,
    piece: { length, height, depth, joint }, film: m.film ? substance(m.film[0]) : NONE, filmUm: m.film?.[1] ?? 0, answers: { ...NO_ANSWERS, ...m.answers }, own: m.own });
}
