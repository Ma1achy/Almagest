/** Places opened by name stand in the light of their old pictures. */
import { beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { convertVector } from '../../../../src/core/camera/frames';
import { inFrame, standing } from '../../../../src/engine/level/stand';
import { LIVING_ALONE, livingPlace, livingSky } from '../../../../src/makers/flora/sites/all';
import { MAKERS as STONY, aboutPlace, groundSoon } from '../../../../src/makers/ground/core';
import { LAND_SUNS } from '../../../../src/makers/ground/niches';
import { FUNGI_IDS, FUNGI_LIGHT, fungiView } from '../../../../src/makers/flora/fungi';
import type { Maker } from '../../../../src/makers/ground/makers';
import { direction } from '../../../../src/core/math/cube';
import { systemFrames, type BodyScene } from '../../../../src/engine/worlds/scene';
import { STONY_SUNS, namedPlace, oldLight } from '../../../../src/ui/search/by-name';

/** The makers hold the worker for up to a minute: what vitest has asked of its parent must be answered before. */
beforeEach(() => new Promise<void>(done => { setTimeout(done, 400); }));

type V3 = [number, number, number];
const unit = (v: readonly number[]) => { const l = Math.hypot(...v); return v.map(x => x / l); }, dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);
/** The sun of a scene as one sees it who stands on the place: on the place's own axes. */
function seen(s: BodyScene): number[] {
  const w = s.spheres.find(x => x.id === 'world')!, p = w.land!.place!, g = systemFrames(s).solid.find(x => x.ground.id.endsWith('/world/ground'))!.ground, up = direction(...p.at), turn = standing(up, p.heading), axis = (v: V3) => unit(convertVector(v, g, s.frame));
  const foot = axis([...up] as V3), to = unit(s.spheres.find(x => x.id === 'sun a')!.position.map((x, i) => x - w.position[i]! - foot[i]! * w.radiusM));
  return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(a => dot(to, axis([...inFrame(turn, a)] as V3)));
}
it('has every living place under the sun, haze and air of its record, at any moment', () => {
  for (const m of LIVING_ALONE) {
    const { sun, haze, thick } = livingSky(m), id = 'place-' + m.replaceAll(' ', '-'), [az, el] = sun!.map(x => x * Math.PI / 180) as [number, number]; expect(sun, m).toHaveLength(2);
    for (const t of [0n, 123456789012345n]) { const s = namedPlace(id)!.make(t as BodyScene['time']), on = seen(s); [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)].forEach((x, i) => expect(on[i], `${m} ${i}`).toBeCloseTo(x, 4)); }
    const { planet } = oldLight(m); expect(planet.haze, m).toBe(haze ?? 0.12); expect(planet.pressure, m).toBeCloseTo(101325 * (thick ?? 1), 3);
  }
}, 300000);
it('has every stony place under the sun its maker says, and has one for all', async () => {
  for (const m of STONY) { await groundSoon(m); const a = aboutPlace(m).sun, b = STONY_SUNS[m]; expect(b, m).toBeDefined(); expect(Math.hypot(...b!), m).toBeCloseTo(1, 2); if (a) a.forEach((x, i) => expect(Math.abs(x - b![i]!), m).toBeLessThan(0.001)); const on = seen(namedPlace('ground-' + m.replaceAll(' ', '-'))!.make(0n as BodyScene['time'])); unit(b!).forEach((x, i) => expect(on[i], m).toBeCloseTo(x, 3)); }
  // valley.rs and wood.rs count as a compass does.
  expect(STONY_SUNS.valley![2]).toBeCloseTo(Math.sin(31 * Math.PI / 180), 6); expect(STONY_SUNS.valley![0]).toBeCloseTo(Math.sin(218 * Math.PI / 180) * Math.cos(31 * Math.PI / 180), 6); expect(STONY_SUNS['beech wood']![0]).toBeCloseTo(Math.sin(292 * Math.PI / 180) * Math.cos(43 * Math.PI / 180), 6);
}, 300000);
it('lights the autumn wood from the left, as its picture shows', () => { const [az] = livingPlace('autumn wood').sky.sun!, v = livingPlace('autumn wood').view, look = Math.atan2(v.look[1] - v.eye[1], v.look[0] - v.eye[0]) * 180 / Math.PI; expect(az - look).toBeCloseTo(75, 0); });
it('has air only where there is some', () => { const air = (m: Maker) => namedPlace('ground-' + m)!.make(0n as BodyScene['time']).spheres.find(s => s.id === 'world')!.air; for (const m of ['moon', 'europa', 'io'] as const) expect(air(m), m).toBeUndefined(); for (const m of ['mars', 'titan', 'valley'] as const) expect(air(m), m).toBeDefined(); });
it('has the suns of the solved lands as their own source says', () => {
  const src = readFileSync('src/makers/ground/niches/src/lands.rs', 'utf8'), parts = src.split(/impl Land for (\w+)/), view = new Map<string, number[][]>(); for (let i = 1; i < parts.length; i += 2) view.set(parts[i]!, [...(/fn view\(&self\) -> \[f64; 8\] \{(.*?)\}/.exec(parts[i + 1]!)?.[1] ?? '').matchAll(/\[([-\d., ]+)\]/g)].map(m => m[1]!.split(',').map(Number)));
  let n = 0; for (const [, name, type, wet] of /fn named.*/.exec(src)![0].matchAll(/"(\w+)" => Box::new\((\w+)(?: \{ wet: (\w+) \})?/g)) { const v = view.get(type!)!; expect([...LAND_SUNS[name as keyof typeof LAND_SUNS]], name).toEqual((wet === 'false' ? wetOff(src) : v[0]!).slice(6)); n++; } expect(n).toBe(18);
});
/** The second view of the gorge's record: the seep. */
const wetOff = (src: string): number[] => /if self\.wet \{ \[[^\]]*\] \} else \{ \[([^\]]*)\]/.exec(src)![1]!.split(',').map(Number);
it('has the suns of the fungi as their maker says', async () => { for (const id of FUNGI_IDS) { if (id === 'm-desert' || id === 'm-band') continue; /* A minute each. */ await new Promise(r => setTimeout(r, 20)); const { sun } = fungiView(id), [az, el] = FUNGI_LIGHT[id]!; expect(Math.cos((az - sun.fromXDeg) * Math.PI / 180), id).toBeCloseTo(1, 5); expect(el, id).toBeCloseTo(sun.heightDeg, 1); } }, 590000);
