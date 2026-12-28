// source: cloud/wild-worlds a1f5b459d living-ground/scenes.ts
import { Scene, type Vector3, mix, noise, sat, scale, smooth, unit } from './kit.ts';
import { type Spot, type Stem, draw, floor, ground, thick, lying, shade, water, wood } from './place.ts';
import { leafColour, season, starColour } from './light.ts';
import './flora.ts';
import { SPECIES } from './plants/species.ts';
import { clearing, type Setup as Planting } from '../../flora/places/setup';
export interface View { scene: Scene; view: Record<string, number | number[]> }
const lerp = (a: Vector3, b: Vector3, t: number): Vector3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export interface Setup extends Omit<Planting, 'extra'> {
  extra?: (sc: Scene, stems: Stem[]) => void;
}
interface Layers {
  scene: Scene;
  draw: typeof draw;
  ground: typeof ground;
  water: typeof water;
  grass: (reflectance: Vector3) => Vector3;
  last: { eye: Vector3 };
}
export const LAST: { eye: Vector3 } = { eye: [0, 0, 0] };
export function scene(o: Setup, layers?: Layers): View & { stems: Stem[]; counts: ReturnType<typeof draw> } {
  const sc = layers?.scene ?? new Scene(), { site } = o; if (o.at) o.eye = [o.at[0], o.at[1]]; o.eye = o.open && !o.at ? clearing(site, o.eye, o.open) : o.eye; const z0 = site.at(o.eye[0], o.eye[1]).z, eye: Vector3 = o.at ?? [o.eye[0], o.eye[1], z0 + o.high], a = o.to[0] * Math.PI / 180, e = o.to[1] * Math.PI / 180, dir: Vector3 = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)], fov = o.fov ?? 62, half = fov * Math.PI / 360 + 0.12;
  (layers?.last ?? LAST).eye = eye;
  const all = (o.stems ?? wood(site, o.trees, eye[0] - o.reach, eye[1] - o.reach, eye[0] + o.reach, eye[1] + o.reach, { bushes: o.bushes, dense: o.dense, young: o.young, bushy: o.bushy, about: [eye[0], eye[1], 60] })).filter(s => { const x = s.x - eye[0], y = s.y - eye[1], r = Math.hypot(x, y); return (o.high > 40 || r > s.S.D * 0.9 + (s.bush ? 1.4 : 0.7) || s.bush && o.stems !== undefined) && (o.stems !== undefined || o.high > 40 || r > 1.25 * s.R || (s.age > 0.55 && !s.bush && r > 0.45 * s.R + 0.8)) && (r < 45 || (x * Math.cos(a) + y * Math.sin(a)) / r > Math.cos(half + 14 / r)) && (o.keep?.(s) ?? true); });
  const counts = (layers?.draw ?? draw)(sc, all, { eye, look: o.look, looks: o.looks, near: o.near, place: o.place, wind: o.wind, blend: o.blend, browse: o.browse }), S = 220, light = shade(all, eye[0] - S, eye[1] - S, 2 * S), T = o.look?.star, grass = layers?.grass ?? ((refl: Vector3) => scale(refl, 0.62)), g = grass(leafColour(season({ chl: 27, car: 9, ant: 0, brown: 0.05 }, Math.min(0.5, o.look?.autumn ?? 0), 0), T).refl), soil: Vector3 = o.soil ?? [0.075, 0.054, 0.037], lit: Vector3 = o.litterColour ?? [0.125, 0.078, 0.045], herb = o.herb ?? 90;
  const out = (r: number) => smooth(o.reach * 0.93, o.reach * 1.0, r), K0 = SPECIES[o.trees[0] ?? 'oak']!, K1 = SPECIES[o.trees[1] ?? 'oak']!, cc = (S: typeof K0) => { const q = leafColour(season(S.pigment, S.evergreen ? 0 : o.look?.autumn ?? 0, S.red ?? 0), T); return [0, 1, 2].map(i => (q.refl[i]! + 0.45 * q.tran[i]!) * 0.52) as Vector3; }, top = lerp(cc(K0), cc(K1), 0.5), tall = K0.H * 0.72;
  (layers?.ground ?? ground)(sc, site, { eye, crowns: (x, y, p, fp) => { const w = out(Math.hypot(x - eye[0], y - eye[1])); return w > 0 ? w * sat(thick(site, x, y, p, fp) * 1.15) : 0; }, lift: (x, y, p, fp) => { const w = out(Math.hypot(x - eye[0], y - eye[1])); return w > 0 ? w * thick(site, x, y, p, fp) * tall * (0.9 + 0.35 * noise(x / 23, y / 23, 5, 8) * smooth(30, 8, fp)) : 0; }, reach: o.far ?? o.reach * (o.high > 5 ? 3.2 : 1.5), n: o.far ? 1100 : o.high > 5 ? 800 : 520, bump: 0.035, relief: (x, y) => (o.relief ?? 0.03) * (noise(x * 1.7, y * 1.7, 1, 5) + 0.5 * noise(x * 5.1, y * 5.1, 3, 6)), colour: (x, y, p: Spot, fp) => { const last = o.tint ?? ((_x: number, _y: number, _p: Spot, c: Vector3) => c); return last(x, y, p, ((): Vector3 => { const l = light(x, y), r = Math.hypot(x - eye[0], y - eye[1]), bare = lerp(soil, lit, sat(1.35 - l * 1.4) * (o.litter ?? 1)), n = noise(x / 2.3, y / 2.3, 1, 9) + noise(x / 11, y / 11, 1, 10), green = (o.grass === null ? 0 : 1) * smooth(0.25, 0.9, l) * smooth(0.1, 0.35, p.wet) * smooth(0.02, 0.25, p.soil) * smooth(1.5, 0.8, Math.hypot(p.gx, p.gy)), far = herb ? mix(0.92, mix(0.30, 0.92, smooth(8, herb, r)), o.appear ?? 1) : 0.92; const c = lerp(bare, lerp(o.grass ?? g, scale(o.grass ?? g, 0.72), sat(0.5 + 0.5 * n)), green * far), rock = smooth(0.25, 0.05, p.soil); const w = out(r); if (w > 0) { const t = thick(site, x, y, p, fp), v = 1 + 0.3 * noise(x / 65, y / 65, 4, 19); return lerp(lerp(c, [0.16, 0.15, 0.135], rock), scale(top, v), w * sat(t * 1.15)); } return scale(lerp(c, [0.16, 0.15, 0.135], rock), (1 + 0.18 * n) * (1 - 0.35 * smooth(0.8, 1, p.wet))); })()); } });
  const wide = Math.cos(half + 0.1); if (o.herbs.length) floor(sc, site, { eye, kinds: o.herbs, light, reach: herb, look: o.look, more: o.more, much: o.much, clear: o.clear, appear: o.appear, blend: o.blend, sway: o.sway, cone: { dir: unit([Math.cos(a), Math.sin(a), 0]), cos: wide } }); lying(sc, site, all, { eye, reach: Math.min(38, herb), stones: o.stones ?? 0.3, litter: o.litter ?? 1, look: o.look, appear: o.appear }); if (site.water !== undefined) (layers?.water ?? water)(sc, site.water, o.reach * 3, eye, o.body); o.extra?.(sc, all);
  let op = 0; for (let k = 0; k < 40; k++) op += light(eye[0] + dir[0] * k * 0.6 + 3 * Math.cos(k), eye[1] + dir[1] * k * 0.6 + 3 * Math.sin(k)) / 40; return { scene: sc, stems: all, counts, view: { stops: (o.stops ?? 0) + (o.high > 40 ? 0 : Math.min(2.6, -Math.log2(0.08 + 0.92 * op))), size: [1920, 1200], eye, look: [eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2]], fov, spp: 96, sun: [215, 42], ...(T ? { star: starColour(T) } : {}), ...o.view } };
}
