import { expect, it } from 'vitest';
import { filmDevice, sample, type FilmId } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';
import { statusRead } from '../../../../../src/engine/render/film/reader';
import { runFilmWgsl } from './wgsl-run';

const W = 16, H = 12, SECONDS = 1 / 60;
// source: shaders/grain.wgsl doseIndex, the shader keeps the curve in steps of a thirty-second of a decade of light, a tenth of a stop
const TABLE_LOG_H = 1 / 32;
// source: OURS, a densitometer is good to a hundredth, and to a hundredth part where the film is dense
const READS_TO = .01;
// source: the densities of the steps of a Kodak Q-13 grey scale, with two steps of the sun's glint over white
const STEPS = [1.95, 1.65, 1.35, 1.05, .75, .45, .15, -.3, -.6];

it.each<FilmId>(['portra', 'ektar', 'vision3_250d_remjet', 'ektachrome_e100', 'provia_100f', 'velvia_50', 'kodachrome_64', 'trix', 'cinestill_print'] as FilmId[])('gives each step of a grey scale the density that the maker of %s publishes for its light', async id => {
  const { stock, lens, mono } = filmDevice(id), fNumber = Math.max(8, lens.fRange![0]!), { iso } = stock.params;
  // source: ISO 2721, the light of a grey card of 18 % that a meter takes for this speed
  const greyCd = 12.5 * fNumber ** 2 / (SECONDS * iso), rows: string[] = [];
  for (const step of STEPS) {
    const cd = greyCd * 10 ** -step / .18, flat = new Float32Array(4 * W * H).fill(cd);
    const { density, rgba } = await runFilmWgsl(flat, W, H, { id, cdPerUnit: 1, skyCd: 0, seconds: SECONDS, fNumber, automatic: false, tracking: true, crop: 1, frame: 714 }, { grain: false, halation: false, lensBlur: false, leaks: false });
    const at = 4 * (W * (H / 2) + W / 2), held = [0, 1, 2].map(k => density[at + k]!), lux = Math.PI / 4 * cd * (lens.transmission ?? 1) * SECONDS / fNumber ** 2;
    const near = [1, 2, 3].map(k => [-1, 1].map(side => sample(stock.hd, Math.log10(lux) + side * TABLE_LOG_H, mono ? 1 : k)).sort((a, b) => a - b)), told = mono ? held : statusRead(stock, held), right = [1, 2, 3].map(k => sample(stock.hd, Math.log10(lux), mono ? 1 : k));
    rows.push(`${step}: ${told.map((d, k) => (d - right[k]!).toFixed(3)).join('/')} shown ${rgba.slice(at, at + 3).join('/')}`);
    told.forEach((d, k) => { expect(Math.max(near[k]![0]! - d, d - near[k]![1]!), `step ${step}, layer ${k}: ${d} for ${right[k]}`).toBeLessThan(READS_TO * Math.max(1, d)); });
  }
  console.log(id, rows.join('  '));
});
