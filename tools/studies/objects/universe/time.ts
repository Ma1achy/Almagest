import { checked } from '../../../../src/app/measure/bench/proof/checked.dev';
import { addressRow, openCatalogue, NOW, Sky } from '../../../../src/universe/catalogue';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import type { Cone, Place, Vec3 } from '../../../../src/universe/interface';

const cosmos = defaultCosmology();
const HOME: Place = { cell: [96, 224, 96], offset: [0, 0, 0] }, now = () => performance.now();
const cone = (magnitude: number, deg: number, moved: Vec3 = [0, 0, 0], turned = 0): Cone => ({ etaNow: cosmos.etaNowMpc, s: 1, origin: HOME, apex: { cell: HOME.cell, offset: moved }, axis: [1, 0.2 + turned, 0.1], cosHalf: Math.cos(deg / 2 * Math.PI / 180), chi: [0, 1.5e4], cut: { magnitude } });
const say = (what: string, ms: number, more = '') => console.log(what.padEnd(58), ms.toFixed(ms < 20 ? 2 : 0).padStart(8), 'ms ', more), rss = () => { (globalThis as { gc?: () => void }).gc?.(); return process.memoryUsage(); };
const few = (f: () => void, n: number) => { const t: number[] = []; for (let i = 0; i < n; i++) { const a = now(); f(); t.push(now() - a); } return t.sort((a, b) => a - b)[n >> 1]!; };
{ const s = new Sky(); s.web.knot(9, [1, 3, 1]); const t0 = now(), n = s.web.made; for (let i = 0; i < 8; i++) s.web.knot(9, [2 + (i >> 2 & 1), 2 + (i >> 1 & 1), i & 1]); say('web: one tile of level 9 (64 Mpc), parents held', (now() - t0) / (s.web.made - n)); }
for (const [mag, deg] of [[11, 40], [12, 40], [13, 40]] as const) {
  const s = openCatalogue(); let t = now(); const e = s.look(cone(mag, deg)); say(`cone ${deg} deg, r < ${mag}: nothing held`, now() - t, `${e.count} galaxies, ${s.web.made} tiles made`);
  const file = s.save(), b = openCatalogue(); b.load(file); b.look(cone(8, 5)); b.forget(); t = now(); const f = b.look(cone(mag, deg)); say('  haloes held, no light yet', now() - t, `${f.count}, ${b.web.made} tiles made, ${(file.byteLength / 1e6).toFixed(1)} MB file`);
  b.forget(); const big: Sky = b; let side = 1; say('  jump of 0.8 Mpc: a new walk, light mostly held', few(() => big.look({ ...cone(mag, deg, [4e5 * (side = -side), 0, 0]), heldOnly: true }), 9));
  b.look(cone(mag, deg)); let i = 0; say('  camera moved a little (up to 0.1 Mpc, 1 degree)', few(() => big.look(cone(mag, deg, [1e4 * (++i % 9), 0, 0], 0.001 * (i % 9))), 40), `held ${(b.cost().bytes / 1e6).toFixed(1)} MB, first run ${(s.cost().bytes / 1e6).toFixed(1)} MB`);
}
const s = openCatalogue(); let t = now(); const r = s.around(HOME, 10, NOW, 1e11); say('radius 10 Mpc, haloes over 1e11: nothing held', now() - t, `${r.count} galaxies, ${s.web.made} tiles made`);
say('  again', few(() => s.around(HOME, 10, NOW, 1e11), 20));
t = now(); const d = s.around(HOME, 3, NOW, 4e9); say('radius 3 Mpc, all dwarfs (4e9): web held', now() - t, `${d.count}`);
const at = addressRow(r, 0), sat = addressRow(r, Array.from({ length: r.count }, (_, i) => i).find(i => r.address[7 * i + 5]! >= 0) ?? 0);
say('record of a central galaxy', few(() => checked(s.recordNow(at, cosmos.etaNowMpc)), 400)); say('record of a satellite', few(() => checked(s.recordNow(sat, cosmos.etaNowMpc)), 400));
t = now(); await s.pair(at); say('pair', now() - t); t = now(); await s.locate({ hi: r.name[0]!, lo: r.name[1]! }); say('locate a held name', now() - t);
t = now(); await s.pick({ logStars: [10.5, 11], bar: true, reach: 100 }, HOME); say('pick a big barred galaxy', now() - t);
t = now(); await s.mean({ magnitude: 20 }); say('mean light, first time (40 epochs)', now() - t); t = now(); await s.mean({ magnitude: 21 }); say('mean light, another cut', now() - t);
s.around(HOME, 1, NOW, 1e11); const m = rss(); console.log('process, with all the catalogues of this test', (m.rss / 1e6).toFixed(0), 'MB resident; heap', (m.heapUsed / 1e6).toFixed(0), 'arrays', (m.arrayBuffers / 1e6).toFixed(0), 'catalogue counts', (s.cost().bytes / 1e6).toFixed(1));
