/** The casts as scenes on a level site: who stands where, and the cast's own camera and sun. */
import { onSite, type KindScene } from '../../engine/scene';
import { animalAt, after, sizeTurn, type Animal, type Part } from '../kind';
import { BRED, BRED_VIEWS } from './bred';
import { bredKey, linesOf } from './cast';
import { CASTS } from './casts';
import { SIZES, VIEWS } from './sizes';
import { SPOTS } from './spots';

const rad = Math.PI / 180, HERE = onSite(0, [0, 0, 0], 0).place;
export function castScene(file: string, like?: string): KindScene<Animal, Part> {
  const { text, pull } = CASTS[file]!, lines = linesOf(text), of = (k: string) => lines.filter(l => l.kind === k), num = (l: string[] | undefined, d: number[]) => l?.map(Number) ?? d, cam = of('camera')[0]?.opt ?? {}, size = num(cam.size, [1600, 1000]), wide = num(cam.fov, [30])[0]!;
  const [sunAz = 0, sunEl = 30] = lines.find(l => l.kind === 'view' && l.name === 'sun')?.words.map(Number) ?? [], seen = VIEWS[file] ?? [num(cam.eye, [0, -20, 2]), num(cam.look, [0, 0, 0])];
  return {
    name: file, heavy: true, ...like && { like: [like] },
    get items() { return of('animal').filter(l => SIZES[`${file} ${l.name}`]).map((l, n) => {
      const at = num(l.opt.at, [0, 0]), a = num(l.opt.yaw, [0])[0]! * rad, c = Math.cos(a), s = Math.sin(a), { turn } = sizeTurn([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]);
      return animalAt(n, { frame: HERE.frame, offset: [at[0]!, at[1]!, at[2] ?? 0], turn: after(HERE.turn, turn) }, { design: `${file} ${l.name}`, pose: '', cast: { file, name: l.name, pull } });
    }); },
    eye: [seen[0]![0]!, seen[0]![1]!, seen[0]![2]!], to: [seen[1]![0]!, seen[1]![1]!, seen[1]![2]!], fovDeg: 2 / rad * Math.atan(Math.tan(wide * rad / 2) * size[1]! / size[0]!), sun: { heightDeg: sunEl, azimuthDeg: ((90 - sunAz) % 360 + 360) % 360 },
  };
}
/** One of the generator's three animals in its place: its sun is 14 degrees up on Vesper, 16 elsewhere, at 160 degrees (place.rs, `sun`). */
export function spotScene(name: string): KindScene<Animal, Part> {
  const a = SPOTS[name]!, [from, to] = BRED_VIEWS[bredKey({ ...a, part: '0' })] ?? [[0, -10, 2], [0, 0, 1]], side = Number(a.scene!.side ?? 160);
  return {
    name, heavy: true, like: [`creature-generator-images/finals/${name}`], eye: [from[0]!, from[1]!, from[2]!], to: [to[0]!, to[1]!, to[2]!], fovDeg: 26, sun: { heightDeg: a.world === 'vesper' ? 14 : 16, azimuthDeg: ((90 - side) % 360 + 360) % 360 },
    get items() { return ['0', '1', '2', 'soil', 'leaves'].filter(part => BRED[bredKey({ ...a, part })]).map((part, n) => animalAt(n, HERE, { design: `${name} ${part}`, pose: '', bred: { ...a, part } })); },
  };
}
/** The generator's sheet of a world: seeds 1 to 64 in rows of eight, each at a size of its own. */
export function sheetScene(world: string): KindScene<Animal, Part> {
  const turn = after(HERE.turn, sizeTurn([Math.cos(-35 * rad), -Math.sin(-35 * rad), 0, 0, Math.sin(-35 * rad), Math.cos(-35 * rad), 0, 0, 0, 0, 1, 0]).turn);
  return {
    name: `sheet ${world}`, heavy: true, like: [`creature-generator-images/sheets/${world}-coat`], eye: [0, -40, 6.4], to: [0, 0, 0], fovDeg: 2 / rad * Math.atan(3.1 * 1.35 / 40), sun: { heightDeg: 37, azimuthDeg: 205 },
    get items() { return Array.from({ length: 64 }, (_, i) => ({ world, seed: i + 1 })).filter(a => BRED[bredKey(a)]).map(a => { const s = BRED[bredKey(a)]!, size = 1 / Math.max((s.hi[2] - s.lo[2]) * 1.12, (Math.hypot(s.hi[0] - s.lo[0], s.hi[1] - s.lo[1])) * 0.75 * 1.1), i = a.seed - 1; return animalAt(i, { frame: HERE.frame, offset: [(i % 8 - 3.5) * 4 / 3, 0, (3.5 - Math.floor(i / 8)) - 0.5 * size * (s.hi[2] + s.lo[2])], turn }, { design: bredKey(a), pose: '', bred: a }, { size }); }); },
  };
}
