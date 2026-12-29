// One still of a named scene: linear light as float32 RGB.
// Bundle with esbuild and run as: node view.mjs SCENE.json MAGNITUDE OUT.f32 [WIDTH HEIGHT [FAR [BACK]]]
// BACK: so many times further from the scene's galaxy than its camera, since a sprite is only a glow when it fills the view.
import { readFileSync, writeFileSync } from 'node:fs';
import { addressRow, mpcOf, openCatalogue, placeOf } from '../../../src/universe/catalogue';
import { ENTRY_BYTES, type Cone, type Vec3 } from '../../../src/universe/interface';
import { cameraOf, draw } from './paint';
import type { Scene } from './scenes';
const sc = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Scene, [mag, w, h, far] = [process.argv[3], process.argv[5] ?? 1920, process.argv[6] ?? 1080, process.argv[7] ?? 1e5].map(Number) as [number, number, number, number];
const back = Number(process.argv[8] ?? 1);
if (back !== 1 && sc.homePlace) { const g = mpcOf(sc.homePlace), c = mpcOf(sc.camera.place); sc.camera.place = placeOf(c.map((v, i) => g[i]! + back * (v - g[i]!)) as Vec3); }
const s = openCatalogue({ hostRoom: 300e6, fieldRoom: 120e6 }), t = performance.now(), cam = cameraOf(sc.camera.look, sc.camera.up, sc.fov, w, h), from = mpcOf(sc.camera.place);
const corner = Math.atan(Math.hypot(w, h) / 2 / cam.scale), clock = sc.clock.s ? sc.clock : { ...sc.clock, s: 1, origin: sc.camera.place };
const cone: Cone = { ...clock, apex: sc.camera.place, axis: sc.camera.look, cosHalf: Math.cos(corner), chi: [0, far], cut: { magnitude: mag } };
const e = s.look(cone), img = new Float32Array(3 * w * h), v = new DataView(e.gpu), d0 = Math.hypot(...from.map((x, i) => x - mpcOf(clock.origin)[i]!)), aCam = clock.s ? s.cosmology.a(clock.etaNow - d0) : 1;
for (let i = 0; i < e.count; i++) {
  const r = s.recordNow(addressRow(e, i), e.eta[i]!), d = from.map((x, a) => v.getInt32(i * ENTRY_BYTES + 4 * a, true) - x + e.offset[3 * i + a]!) as Vec3;
  draw(img, cam, r, d, Math.min(1, 1 / (1 + r.galaxy.z) / aCam), aCam, 0.75);
}
writeFileSync(process.argv[4]!, new Uint8Array(img.buffer));
console.log(sc.name, 'galaxies', e.count, 'brightest', e.count ? e.rank[0]!.toFixed(1) : '-', ((performance.now() - t) / 1000).toFixed(0) + 's', 'tiles', s.web.made);
