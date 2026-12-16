// GAMER calibration: column maps from the CPU twin (physics/dust/gamer.ts).
// usage: vite-node tools/gamer-cal-gen.ts <configs.json> <outdir> <shard> <nshards>
// Each config: { id, nu, nuSmall, fBreak, alpha, floor, top (kpc), shear, seed, mode: 'mw' | 'ss' }.
// SS mode: a 7.7 pc patch at 0.03 pc/px through a cloud of the same depth
// (64 samples, 0.12 pc apart) for the small-scale spectrum (Polaris Flare).
// MW mode mirrors noise-fit's Edenhofer measurement: a face-on patch of
// 256 x 256 px at 9 pc centred on the Sun (R = 8.2 kpc), dust density
// integrated through a sech^2 layer, field filtered at the pixel footprint.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { defaultDustFieldParams } from '../src/photometric/physics/dust/field';
import { gamerG, gamerMean, gamerSum, type GamerParams } from '../src/photometric/physics/dust/gamer';

const [cfgPath, out, shardS, nS] = process.argv.slice(2);
const cfgs = JSON.parse(readFileSync(cfgPath!, 'utf8')) as { id: string; nu: number; nuSmall?: number; fBreak?: number; alpha: number; floor: number; top: number; seed: number; mode: string; shear?: number }[];
const shard = Number(shardS), nshards = Number(nS);
const N = 256, RSUN = 8.2, H = 0.1;
for (let c = shard; c < cfgs.length; c += nshards) {
  const cfg = cfgs[c]!;
  const file = `${out}/${cfg.id}.f32`;
  if (existsSync(file)) continue;
  const p = defaultDustFieldParams(1);
  p.topPeriod = cfg.top;
  p.shear = (cfg as { shear?: number }).shear ?? 0.646736577;
  p.vertical = 1 / Math.sqrt(0.846);
  p.phase = [0.137 + 0.37 * cfg.seed, 0.611 + 0.53 * cfg.seed, 0.293 + 0.71 * cfg.seed];
  const g: GamerParams = { nu: cfg.nu, nuSmall: cfg.nuSmall ?? cfg.nu, fBreak: cfg.fBreak ?? 1e9, alpha: cfg.alpha, floor: cfg.floor };
  const ss = cfg.mode === 'ss';
  const PIX = ss ? 0.00003 : 0.009, NZ = ss ? 64 : 16, ZMAX = ss ? 0.5 * N * 0.00003 : 0.3;
  const m = gamerMean(g);
  // Cache G on a grid in (z_r, sigma_u) for speed: sigma_u is constant at a fixed footprint.
  const s0 = gamerSum(p, g, [RSUN, 0, 0], PIX);
  const su = s0.su;
  const ZT = 8, NT = 4001, tab = new Float64Array(NT);
  for (let i = 0; i < NT; i++) tab[i] = gamerG(-ZT + 2 * ZT * i / (NT - 1), su, g) / m;
  const phi = (zr: number) => { const x = (Math.min(ZT, Math.max(-ZT, zr)) + ZT) / (2 * ZT) * (NT - 1); const i = Math.min(NT - 2, Math.floor(x)); return tab[i]! + (x - i) * (tab[i + 1]! - tab[i]!); };
  const col = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = RSUN + (i + 0.5 - N / 2) * PIX, y = (j + 0.5 - N / 2) * PIX;
    let s = 0, w = 0;
    for (let k = 0; k < NZ; k++) {
      const z = -ZMAX + 2 * ZMAX * (k + 0.5) / NZ;
      const wz = ss ? 1 : 1 / Math.cosh(z / H) ** 2;
      s += wz * phi(gamerSum(p, g, [x, y, z], PIX).zr); w += wz;
    }
    col[i + N * j] = s / w;
  }
  writeFileSync(file, Buffer.from(col.buffer));
  writeFileSync(`${out}/${cfg.id}.json`, JSON.stringify({ ...cfg, su }));
}
