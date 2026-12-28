// source: cloud/wild-worlds a1f5b459d living-ground/scenes.ts
import { Scene, type Vector3, mix, noise, sat, scale, smooth, unit } from './kit.ts';
import { type Spot, type Stem, draw, floor, ground, thick, lying, water } from './place.ts';
import { frame, type Setup } from './framing';
export type { Setup };
import { leafColour, season } from './light.ts';
import './flora.ts';
import { SPECIES } from './plants/species.ts';
export interface View { scene: Scene; view: Record<string, number | number[]> }
const lerp = (a: Vector3, b: Vector3, t: number): Vector3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
interface Layers {
  scene: Scene;
  draw: typeof draw;
  ground: typeof ground;
  water: typeof water;
  grass: (reflectance: Vector3) => Vector3;
  last: { eye: Vector3 };
}
export function scene(o: Setup, layers?: Layers): View & { stems: Stem[]; counts: ReturnType<typeof draw> } {
  const sc = layers?.scene ?? new Scene(), { site } = o;
  const framed = frame(o, layers?.last), { eye, a, half, stems: all } = framed;
  const counts = (layers?.draw ?? draw)(sc, all, { eye, look: o.look, looks: o.looks, near: o.near, place: o.place, wind: o.wind, blend: o.blend, browse: o.browse }), light = framed.lighting(), T = o.look?.star, grass = layers?.grass ?? ((refl: Vector3) => scale(refl, 0.62)), g = grass(leafColour(season({ chl: 27, car: 9, ant: 0, brown: 0.05 }, Math.min(0.5, o.look?.autumn ?? 0), 0), T).refl), soil: Vector3 = o.soil ?? [0.075, 0.054, 0.037], lit: Vector3 = o.litterColour ?? [0.125, 0.078, 0.045], herb = o.herb ?? 90;
  const out = (r: number) => smooth(o.reach * 0.93, o.reach * 1.0, r), K0 = SPECIES[o.trees[0] ?? 'oak']!, K1 = SPECIES[o.trees[1] ?? 'oak']!, cc = (S: typeof K0) => { const q = leafColour(season(S.pigment, S.evergreen ? 0 : o.look?.autumn ?? 0, S.red ?? 0), T); return [0, 1, 2].map(i => (q.refl[i]! + 0.45 * q.tran[i]!) * 0.52) as Vector3; }, top = lerp(cc(K0), cc(K1), 0.5), tall = K0.H * 0.72;
  (layers?.ground ?? ground)(sc, site, { eye, crowns: (x, y, p, fp) => { const w = out(Math.hypot(x - eye[0], y - eye[1])); return w > 0 ? w * sat(thick(site, x, y, p, fp) * 1.15) : 0; }, lift: (x, y, p, fp) => { const w = out(Math.hypot(x - eye[0], y - eye[1])); return w > 0 ? w * thick(site, x, y, p, fp) * tall * (0.9 + 0.35 * noise(x / 23, y / 23, 5, 8) * smooth(30, 8, fp)) : 0; }, reach: o.far ?? o.reach * (o.high > 5 ? 3.2 : 1.5), n: o.far ? 1100 : o.high > 5 ? 800 : 520, bump: 0.035, relief: (x, y) => (o.relief ?? 0.03) * (noise(x * 1.7, y * 1.7, 1, 5) + 0.5 * noise(x * 5.1, y * 5.1, 3, 6)), colour: (x, y, p: Spot, fp) => { const last = o.tint ?? ((_x: number, _y: number, _p: Spot, c: Vector3) => c); return last(x, y, p, ((): Vector3 => { const l = light(x, y), r = Math.hypot(x - eye[0], y - eye[1]), bare = lerp(soil, lit, sat(1.35 - l * 1.4) * (o.litter ?? 1)), n = noise(x / 2.3, y / 2.3, 1, 9) + noise(x / 11, y / 11, 1, 10), green = (o.grass === null ? 0 : 1) * smooth(0.25, 0.9, l) * smooth(0.1, 0.35, p.wet) * smooth(0.02, 0.25, p.soil) * smooth(1.5, 0.8, Math.hypot(p.gx, p.gy)), far = herb ? mix(0.92, mix(0.30, 0.92, smooth(8, herb, r)), o.appear ?? 1) : 0.92; const c = lerp(bare, lerp(o.grass ?? g, scale(o.grass ?? g, 0.72), sat(0.5 + 0.5 * n)), green * far), rock = smooth(0.25, 0.05, p.soil); const w = out(r); if (w > 0) { const t = thick(site, x, y, p, fp), v = 1 + 0.3 * noise(x / 65, y / 65, 4, 19); return lerp(lerp(c, [0.16, 0.15, 0.135], rock), scale(top, v), w * sat(t * 1.15)); } return scale(lerp(c, [0.16, 0.15, 0.135], rock), (1 + 0.18 * n) * (1 - 0.35 * smooth(0.8, 1, p.wet))); })()); } });
  const wide = Math.cos(half + 0.1); if (o.herbs.length) floor(sc, site, { eye, kinds: o.herbs, light, reach: herb, look: o.look, more: o.more, much: o.much, clear: o.clear, appear: o.appear, blend: o.blend, sway: o.sway, cone: { dir: unit([Math.cos(a), Math.sin(a), 0]), cos: wide } }); lying(sc, site, all, { eye, reach: Math.min(38, herb), stones: o.stones ?? 0.3, litter: o.litter ?? 1, look: o.look, appear: o.appear }); if (site.water !== undefined) (layers?.water ?? water)(sc, site.water, o.reach * 3, eye, o.body); o.extra?.(sc, all);
  return { scene: sc, stems: all, counts, view: framed.view(light) };
}
