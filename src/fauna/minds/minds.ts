/**
 * Herds, boars, hunters and what befalls them (cloud/exact-minds whole, in Rust: core/): who is born and dies in which year, where each group goes through a day, how a hunt runs, and each body in its stride. Every
 * moment is asked for directly and comes out the same however it is reached: by a jump, by waiting, or backwards. The region has ground of its own; metres, z up.
 */
import { wasmCore } from '../../engine/wasm';
import { type Frame, frameOf } from '../motion/motion';

interface Core { memory: WebAssembly.Memory; answer(): number; company(seed: number, kind: number, group: number, s: number, part: number): number; pose(seed: number, kind: number, group: number, slot: number, s: number, part: number): number; hunts(seed: number, year: number): number; height(seed: number, x: number, y: number): number; level(seed: number): number; fingerprint(kind: number, year: bigint, seed: bigint, how: number): bigint }
export const mindsCore = wasmCore<Core>('minds', () => new URL('./minds.wasm', import.meta.url), 'b28a2a19f6fc', { env: { land: () => { throw new Error('The region has its own ground'); } } });
export const MINDS = ['deer', 'boar', 'hunter', 'bird'] as const;
export type Mind = (typeof MINDS)[number];
export const GROUPS: Readonly<Record<Mind, number>> = { deer: 4, boar: 3, hunter: 2, bird: 1 };
/** Its day and its year, s: the year begins at the northern spring. */
export const DAY_S = 86400, YEAR_S = 365 * DAY_S;
type V3 = [number, number, number];
export interface Minded { slot: number; born: number; female: boolean; /** At the shoulder, m. */ high: number; p: V3; v: V3; lies: boolean; watches: number }
export interface Hunt { atS: number; hunters: number; herd: number; prey: number; caught: boolean }
const ask = (f: (c: Core) => number): Float64Array => mindsCore.ask(c => { const n = f(c); return new Float64Array(c.memory.buffer, c.answer(), n).slice(); }), split = (t: number): [number, number] => [Math.floor(t), t - Math.floor(t)];
/** Everyone of a group who is there at `t`, seconds of the region's clock. */
export function companyAt(seed: number, kind: Mind, group: number, t: number): Minded[] { const a = ask(c => c.company(seed, MINDS.indexOf(kind), group, ...split(t))); return Array.from({ length: a.length / 12 }, (_, i) => { const f = (k: number) => a[12 * i + k]!; return { slot: f(0), born: f(1), female: f(2) > 0, high: f(3), p: [f(4), f(5), f(6)], v: [f(7), f(8), f(9)], lies: f(10) > 0, watches: f(11) }; }); }
/** Joints, feet, neck and all of one of them, as the motion system gives them (src/fauna/motion). */
export const poseAt = (seed: number, kind: Mind, group: number, slot: number, t: number): Frame => frameOf(ask(c => c.pose(seed, MINDS.indexOf(kind), group, slot, ...split(t))));
export function huntsOf(seed: number, year: number): Hunt[] { const a = ask(c => c.hunts(seed, year)); return Array.from({ length: a.length / 5 }, (_, i) => ({ atS: a[5 * i]!, hunters: a[5 * i + 1]!, herd: a[5 * i + 2]!, prey: a[5 * i + 3]!, caught: a[5 * i + 4]! > 0 })); }
export const heightAt = (seed: number, x: number, y: number): number => mindsCore.ask(c => c.height(seed, x, y));
