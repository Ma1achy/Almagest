/** All tables of a feeding pair at a scene's camera, for draw-pair.py: node pair-rows OUT WIDTH [light.f32|-] [flow.u8|-] ID... The study's own table of light and its own flow may stand in place of ours, so that the drawing alone is compared. */
import fs from 'node:fs';
import { FEED_OFFSETS, askFlow, FeedingRows, feedingRows } from '../../../../src/kinds/cosmos/star/feeding';
import { pairOf } from '../../../../src/kinds/cosmos/star/feeding/pair';
import { makeFlow, packFlow } from '../../../../src/kinds/cosmos/star/feeding/flow';
import { makeStar } from '../../../../src/kinds/cosmos/star/feeding/star';
import { glowRows } from '../../../../src/kinds/cosmos/star/neutron';
import { LAYER_TEXELS, layers } from '../../../../src/engine/render/worlds/layers';
import { PAIR_PLACES } from '../../../../src/ui/place/index';
import { feedsOf, pairSystem } from '../../../../src/universe/systems/stars/feeding/record';
type V3 = [number, number, number];
const [out, width, light, flow, ...ids] = process.argv.slice(2), read = (f: string) => new Uint8Array(fs.readFileSync(f)); fs.mkdirSync(out!, { recursive: true });
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const stars = new Map<string, ReturnType<typeof makeStar>>(); let gas: Float32Array | undefined;
for (const id of ids) {
  const p = PAIR_PLACES.find(x => x.id === id)!, s = pairSystem(p.system), seed = 1, f = feedsOf(s.bodies[0]!, s.bodies[1]!, s.bodies[1]!.day, seed, 0), { eye, look, up, fov } = p.view!, fw = unit(look.map((x, i) => x - eye[i]!) as V3), r = unit(cross(fw, up)), u = cross(r, fw), view = (v: readonly number[]): V3 => [dot(v, r), -dot(v, u), -dot(v, fw)];
  const W = Number(width), H = Math.round(W * 9 / 16), bands = { channels: [.62, .54, .45].map(x => [[x, 1]]) as [number, number][][], z: 0 }, t0 = performance.now(), pair = pairOf(f, seed), key = JSON.stringify(pair.ask);
  let star = stars.get(key); if (!star) stars.set(key, star = makeStar(pair.ask)); const t1 = performance.now(); gas ??= flow !== '-' ? packFlow(read(flow!)) : makeFlow(askFlow(seed)).flow; const t2 = performance.now();
  const all = new Float32Array(4 * LAYER_TEXELS * FEED_OFFSETS.all), at = (l: number) => 4 * LAYER_TEXELS * l, km = pair.a / 1e5;
  const g = light !== '-' ? new Float32Array(read(light!).buffer) : glowRows(bands), b2 = bands;
  all.set(feedingRows(pair, { giver: 'B', feeds: f, seed, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], period: s.bodies[1]!.day }, [0, 1], view, view(eye.map(x => -x * km)), b2, 0n, 2), 0); all.set(g, at(FEED_OFFSETS.light)); all.set(layers(pair.near, 3), at(FEED_OFFSETS.near)); all.set(layers(star.warm, 4), at(FEED_OFFSETS.warm)); all.set(layers(star.skin, 49), at(FEED_OFFSETS.skin)); all.set(gas, at(FEED_OFFSETS.flow));
  if (light !== '-') { [2.9, .3, .75].forEach((x, i) => { all[FeedingRows.float('level') + 4 * i + 3] = x; });
      const r0 = pair.light, tab = (T: number, c: number) => { if (T < 500) return 0; const x = Math.log(T / 500) / Math.log(2e7) * 2700, i = Math.floor(x); return Math.exp(g[4 * i + c]! * (1 - x + i) + g[4 * i + 4 + c]! * (x - i)); }; for (let c = 0; c < 3; c++) { let w = 0; for (let i = 1; i < 512; i++) w += .5 * (tab(r0.T[i]!, c) * r0.r[i]! + tab(r0.T[i - 1]!, c) * r0.r[i - 1]!) * (r0.r[i - 1]! - r0.r[i]!); all[28 + c] = w * 2 * Math.PI ** 2 / pair.a ** 2; } }
  fs.writeFileSync(`${out}/${id}.rows`, new Uint8Array(all.buffer)); fs.writeFileSync(`${out}/${id}.json`, JSON.stringify({ W, H, focal: W / (2 * Math.tan(fov * Math.PI / 360)) })); console.log(id, 'star', Math.round(t1 - t0), 'ms, flow', Math.round(t2 - t1), 'ms'); console.log(JSON.stringify({ ...pair.set, watts: pair.watts, sky: undefined }));
}
