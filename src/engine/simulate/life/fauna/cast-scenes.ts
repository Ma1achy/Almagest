import * as det from '../../../../core/math/det';
import { placedAnimal } from './placement';
import { onSite, type KindScene } from '../../../run/things/scene';
import { after, sizeTurn, type Animal, type Part } from './kind';
import { BRED, BRED_VIEWS } from '../../../../makers/life/fauna/cast/bred';
import { CAST_PLACES as AGES } from '../../../../makers/life/flora/forest/elsewhere';
import { CAUSED, CausedPlace } from '../../../../makers/life/flora/sites/caused';
import type { Quat } from '../../../../core/physics/matter/types';
import type { Vector3 } from '../../../../makers/life/fauna/plans/kit';
import type { Being } from '../../../../makers/life/fauna/plans/words';
import { bodiesOf, bredKey, linesOf } from '../../../../makers/life/fauna/cast/index';
import { heightAt, placeOf } from '../../../../makers/life/fauna/cast/land';
import { CASTS } from '../../../../makers/life/fauna/cast/casts';
import { SIZES, VIEWS } from '../../../../makers/life/fauna/cast/sizes';
import { SPOTS } from '../../../../makers/life/fauna/cast/spots';
import { GROUPS } from '../../../../makers/life/fauna/cast/groups';

const rad = Math.PI / 180, HERE = onSite(0, [0, 0, 0], 0).place;
const CLIPS: Readonly<Record<string, number>> = { run: 2, glide: 2, walk: 4.5, herd: 4, 'nest-film': 4 };
export function castItems(file: string): { being: Being; at: [number, number, number]; turn: Quat }[] {
  const { text, pull } = CASTS[file]!, place = placeOf(file);
  return bodiesOf(text).filter(l => SIZES[`${file} ${l.name}`]).map(l => {
    const [x = 0, y = 0, z = 0] = l.opt.at?.map(Number) ?? [], a = Number(l.opt.yaw?.[0] ?? 0) * rad, c = det.cos(a), s = det.sin(a);
    return {
      being: { design: `${file} ${l.name}`, pose: '', cast: { file, name: l.name, pull, ...file in CLIPS && l.kind === 'animal' && { film: CLIPS[file]! } } },
      at: [x, y, z + (place ? heightAt(place, x, y) : 0)],
      turn: sizeTurn([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]).turn };
  });
}
export function castScene(file: string, like?: string): KindScene<Animal, Part> {
  const { text } = CASTS[file]!,
    lines = linesOf(text),
    num = (l: string[] | undefined, d: number[]) => l?.map(Number) ?? d,
    cam = lines.find(l => l.kind === 'camera')?.opt ?? {},
    size = num(cam.size, [1600, 1000]);
  const place = placeOf(file), [sunAz = 0, sunEl = 30] = lines.find(l => l.kind === 'view' && l.name === 'sun')?.words.map(Number)
    ?? (place ? AGES[file]!().view?.sun as number[] | undefined : undefined)
    ?? [], seen = () => {
    if (place) {
      const v = new CausedPlace(CAUSED[`l-${file}`]!()), [x, y] = v.middle, at = (p: Vector3): readonly [number, number, number] => [p[0] + x, p[1] + y, p[2]];
      return { eye: at(v.view.eye), to: at(v.view.look), fov: v.view.fov };
    }
    const [eye, to] = VIEWS[file] ?? [num(cam.eye, [0, -20, 2]), num(cam.look, [0, 0, 0])];
    return { eye: [eye[0]!, eye[1]!, eye[2]!] as const, to: [to[0]!, to[1]!, to[2]!] as const, fov: num(cam.fov, [30])[0]! };
  };
  return {
    name: file, heavy: true, ...like && { like: [like] },
    get items() { return castItems(file).flatMap(({ being, at, turn }, n) => placedAnimal(n, { frame: HERE.frame, offset: at, turn: after(HERE.turn, turn) }, being)); },
    get eye() {
      return seen().eye;
    }, get to() {
      return seen().to;
    }, get fovDeg() {
      return 2 / rad * det.atan(det.tan(seen().fov * rad / 2) * size[1]! / size[0]!);
    }, sun: { heightDeg: sunEl, azimuthDeg: ((90 - sunAz) % 360 + 360) % 360 },
  };
}
// source: place.rs sun (14 deg Vesper, 16 deg elsewhere, az 160 deg)
export function spotScene(name: string): KindScene<Animal, Part> {
  const a = SPOTS[name]!, [from, to] = BRED_VIEWS[bredKey({ ...a, part: '0' })] ?? [[0, -10, 2], [0, 0, 1]], side = Number(a.scene!.side ?? 160);
  return {
    name, heavy: true, like: [`creature-generator-images/finals/${name}`], eye: [from[0]!, from[1]!, from[2]!],
      to: [to[0]!, to[1]!, to[2]!], fovDeg: 26, sun: { heightDeg: a.world === 'vesper' ? 14 : 16, azimuthDeg: ((90 - side) % 360 + 360) % 360 },
    get items() {
      return ['0', '1', '2', 'soil', 'leaves'].filter(part => BRED[bredKey({ ...a, part })]).flatMap((part, n) => placedAnimal(n, HERE, { design: `${name} ${part}`, pose: '', bred: { ...a, part } }));
    },
  };
}
export function sheetScene(world: string, plant?: true): KindScene<Animal, Part> {
  const c = det.cos((plant ? -17.5 : -35) * rad), b = det.sin((plant ? -17.5 : -35) * rad), turn = after(HERE.turn, sizeTurn([c, -b, 0, 0, b, c, 0, 0, 0, 0, 1, 0]).turn);
  return {
    name: `${plant ? 'plants' : 'sheet'} ${world}`, heavy: true, like: [`creature-generator-images/sheets/${plant
      ? `plants-${world}` : `${world}-coat`}`], eye: [0, -40, 6.4], to: [0, 0, 0], fovDeg: 2 / rad * det.atan(3.1 * 1.35 / 40),
        sun: plant ? { heightDeg: 33, azimuthDeg: 157 } : { heightDeg: 37, azimuthDeg: 205 },
    get items() {
      return Array.from({ length: 64 }, (_, i) => ({ world, seed: i + 1, ...plant && { plant } })).filter(a => BRED[bredKey(a)]).flatMap(a => {
        const s = BRED[bredKey(a)]!, size = 1 / Math.max((s.hi[2] - s.lo[2]) * 1.12, (det.hypot(s.hi[0] - s.lo[0], s.hi[1] - s.lo[1])) * 0.75 * 1.1), i = a.seed - 1;
        return placedAnimal(
          i,
          { frame: HERE.frame, offset: [(i % 8 - 3.5) * 4 / 3, 0, (3.5 - Math.floor(i / 8)) - 0.5 * size * (s.hi[2] + s.lo[2])], turn },
          { design: bredKey(a), pose: '', bred: a },
          { size }
        );
      });
    },
  };
}
export function groupScene(name: string): KindScene<Animal, Part> {
  const g = GROUPS[name]!, c = det.cos(g.yawDeg * rad), s = det.sin(g.yawDeg * rad), turn = after(HERE.turn, sizeTurn([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]).turn), [x, y, z] = g.sun;
  return {
    name, heavy: true, like: [`creature-generator-images/${g.like}`], eye: g.eye, to: g.to, fovDeg: g.fovDeg, sun: {
      heightDeg: det.asin(z / det.hypot(x, y, z)) / rad,
      azimuthDeg: (det.atan2(x, y) / rad + 360) % 360 },
    get items() { return g.who.flatMap(({ a, at }, i) => placedAnimal(i, { frame: HERE.frame, offset: [...at], turn }, { design: bredKey(a), pose: '', bred: a })); },
  };
}
