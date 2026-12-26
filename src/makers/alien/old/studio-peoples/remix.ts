// @ts-nocheck
// The old makers' own text (cloud/studio-peoples 5d73eeda0, photoreal/tools/objects/studio-peoples/remix.ts): only where it imports from is changed, and what a line of its own says. Do not edit; ask it from outside.
// The designed peoples as points in a space: relatives from other seeds, loans of things, and mixes of two. All of it gives records again.
import type { Num } from './say.ts';
import { chance, word } from './say.ts';
import { COMMON, type Thing } from './make.ts';
import type { Part } from './parts.ts';
import { type Studio, type Tongue, settled } from './people.ts';
import { mixed } from '../other-peoples/people.ts';
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** Ranges that hold for the numbers of any tongue; outside them nothing was tried. */
export const RANGE: Record<string, [number, number]> = { round: [0, 1], rise: [0.05, 40], taper: [-1, 1], lean: [0, 30], closed: [0, 1], heavy: [0, 1], even: [0, 1], beat: [0.5, 60], nest: [1, 40], rough: [0, 1], accent: [0, 1] };
/** Another town of the same people: new seed, every range of its things moved a little, all stuffs a little lighter or darker, warmer or colder. far 0..1. */
export function kin<T extends Studio>(p: T, seed: number, far = 0.5): T { const r = copy(p), u = (k: string, i = 0) => chance(seed, word(k), i); r.seed = seed; r.id = `${p.id}-${seed}`; if (!r.look) return r;
  for (const [n, t] of Object.entries(r.look.place.things)) for (const [k, v] of Object.entries(t.vars ?? {})) if (Array.isArray(v) && v.every(x => typeof x === 'number')) { const [a, b] = v as [number, number]; if (a < 0 || (a === 0 && b <= 6)) continue; const f = 1 + 0.45 * far * (2 * u(n + k) - 1), w = 1 + 0.6 * far * u(n + k, 1), m = (a + b) / 2 * f, d = (b - a) / 2 * w * f; t.vars![k] = [Math.max(0.05, m - d), m + d]; }
  for (const [n, s] of Object.entries(r.look.stuff)) if (!s.emit) { const l = 1 + 0.35 * far * (2 * u(n, 2) - 1), w = 0.16 * far * (2 * u(n, 3) - 1); s.refl = s.refl.map((x, i) => Math.min(0.88, x * l * (1 + w * (1 - i)))) as typeof s.refl; } return r; }
const parts = (t: Thing): Part[] => t.parts;
/** Names of things and stuffs that a thing cannot stand without. */
export function needs(p: Studio, thing: string): { things: string[]; stuff: string[] } { const T = new Set<string>(), S = new Set<string>(), go = (n: string) => { if (T.has(n)) return; const t = p.look!.place.things[n]; if (!t) return; T.add(n); for (const q of parts(t)) { for (const k of ['mat', 'leafmat', 'gable', 'skin', 'coat', 'legmat', 'eye', 'capmat']) if (typeof q[k] === 'string') S.add(q[k] as string); if (q.p === 'thing') go(q.of as string); } }; go(thing); return { things: [...T], stuff: [...S].filter(s => p.look!.stuff[s]) }; }
/** Lends a thing of one people to another: it stands wherever `instead` stood, with its own stuffs under new names. */
export function lend<T extends Studio>(from: Studio, thing: string, to: T, instead: string): T { const r = copy(to), n = needs(from, thing), tag = (s: string) => `${from.id}.${s}`; if (!n.things.length) throw new Error(`${from.id} has no ${thing}`); for (const s of n.stuff) r.look!.stuff[tag(s)] = copy(from.look!.stuff[s]!);
  for (const t of n.things) { const c = copy(from.look!.place.things[t]!); for (const q of parts(c)) { for (const k of ['mat', 'leafmat', 'gable', 'skin', 'coat', 'legmat', 'eye', 'capmat']) if (n.stuff.includes(q[k] as string)) q[k] = tag(q[k] as string); if (q.p === 'thing' && n.things.includes(q.of as string)) q.of = tag(q.of as string); } r.look!.place.things[tag(t)] = c; }
  for (const l of r.look!.place.layers) { if (l.thing === instead) { l.thing = tag(thing); delete l.vars; } if (l.mix) l.mix = l.mix.map(([m, w]) => [m === instead ? tag(thing) : m, w]); } for (const [k, t] of Object.entries(r.look!.place.things)) if (!k.includes('.')) for (const q of parts(t)) if (q.p === 'thing' && q.of === instead) { q.of = tag(thing); delete q.vars; } r.id = `${to.id}+${from.id}`; return r; }
/** Way of making things between two peoples. */
export function between(a: Tongue, b: Tongue, t: number): Tongue { const r = copy(t < 0.5 ? a : b); for (const k of Object.keys(RANGE) as (keyof Tongue)[]) { const x = a[k] as number, y = b[k] as number; (r as unknown as Record<string, Num>)[k] = k === 'rise' || k === 'beat' ? Math.sqrt(Math.max(1e-3, x) ** (2 * (1 - t)) * Math.max(1e-3, y) ** (2 * t)) : x + (y - x) * t; } r.colours = [...a.colours.slice(0, t < 0.5 ? 2 : 1), ...b.colours.slice(0, t < 0.5 ? 1 : 2)]; r.lamp = { ...r.lamp, K: a.lamp.K && b.lamp.K ? a.lamp.K + (b.lamp.K - a.lamp.K) * t : t < 0.5 ? a.lamp.K : b.lamp.K, high: a.lamp.high + (b.lamp.high - a.lamp.high) * t, each: a.lamp.each + (b.lamp.each - a.lamp.each) * t }; return r; }
/** Two peoples run together, for the maker of settlements. */
export const towns = (a: Studio, b: Studio, t: number, seed: number) => { const x = settled(a), y = settled(b); return x && y ? mixed(x, y, t, `${a.id}-${b.id}`, seed) : null; };
void COMMON;
