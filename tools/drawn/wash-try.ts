/** Washes over a finished picture of the engine's, on the processor, to choose settings by eye: wash-try.ts <picture.png> <out>. */
import { readPng, writePng } from './files'; import { kit } from './draw-galaxy'; import { keyed, over, wash, type Picture, type WashAsk } from '../../src/photometric/drawn/paint';
const [src, out] = process.argv.slice(2), s = readPng(src!), K = kit(), n = s.w * s.h, key = keyed({ w: s.w, h: s.h, rgb: Float32Array.from({ length: 3 * n }, (_, k) => s.data[s.ch * Math.floor(k / 3) + k % 3]! / 255) });
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, extra = key.points.map((k, i) => (k - 1) * (.3 * key.rgb[3 * i]! + .55 * key.rgb[3 * i + 1]! + .15 * key.rgb[3 * i + 2]!));
/** Stars in three steps, as in wash.wgsl (there the faint ones are tinted too). */
const bare = extra.map(e => .34 * smooth(.05, .1, e) + .34 * smooth(.24, .31, e) + .32 * smooth(.55, .64, e));
const place = (x: number, y: number) => [(x - s.w / 2) / 85, (s.h / 2 - y) / 60, 0] as const, steps = [.1, .25, .45, .72, 1.1, 1.6, 2.2], go = (name: string, p: Picture, ask: WashAsk) => writePng(`${out}/${name}.png`, s.w, s.h, over(wash(p, place, K.tooth, 512, { soft: 3, steps, ...ask })));
go('a', key, { wet: .66, colour: 1.35, rim: .45, bare }); go('b', key, { wet: .6, colour: 1.35, rim: .5, bare, steps: [.12, .45, .9, 1.35], strength: .62, margin: .06 * s.h });
writePng(`${out}/base.png`, s.w, s.h, over(key.rgb));
