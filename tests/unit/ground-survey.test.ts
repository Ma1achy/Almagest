import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CELLS, finestLevel, texelM } from '../../src/core/cube';
import { twoSuns } from '../../src/engine/body/scene';
import { makePage } from '../../src/kinds/planet/land/page';
import { sheet, world, type World } from '../../src/kinds/planet/land/relief';
import { encodePng } from '../../src/names/picture/png';
import { C, CHANNELS } from '../../src/makers/land/planet-surfaces/height';
import type { MadeSheet } from '../../src/kinds/planet/land/made';
import { sampleWorlds } from './ground-sample';

const phase = process.env.GROUND_SURVEY;
const widthsM = [100000, 1000, 10, 1];
const levelOf = (w: World, stepM: number) => Math.min(finestLevel(w.radiusM), Math.max(0, Math.ceil(Math.log2(texelM(w.radiusM, 0) / stepM))));

async function picture(w: World, name: string, face: number) {
  const size = 96, width = size * widthsM.length, data = new Uint8ClampedArray(width * size * 4);
  for (const [slot, wideM] of widthsM.entries()) {
    const stepM = wideM / size, level = levelOf(w, stepM), pitchM = texelM(w.radiusM, level);
    const half = Math.ceil(Math.tan(wideM / 2 / w.radiusM) * w.radiusM / pitchM) + 2;
    const side = 2 * half + 1, start = CELLS / 2 * 2 ** level - half;
    const { h } = sheet(w, face, level, start, start, side, side);
    const at = (x: number, y: number) => {
      const node = (n: number) => half + Math.tan((n + .5 - size / 2) * stepM / w.radiusM) * w.radiusM / pitchM;
      const a = node(x), b = node(y), i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j;
      const row = (k: number) => (1 - f) * h[k]! + f * h[k + 1]!;
      return (1 - g) * row(j * side + i) + g * row((j + 1) * side + i);
    };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x + .5, y) - at(x - .5, y)) / stepM, dy = (at(x, y + .5) - at(x, y - .5)) / stepM;
      const light = (.8 * dx + .6 * dy + .2) / Math.hypot(1, .2) / Math.hypot(dx, dy, 1);
      const v = 255 * Math.sqrt(Math.max(0, light));
      data.set([v, v, v, 255], 4 * (y * width + slot * size + x));
    }
  }
  writeFileSync(`out/${name}-${phase}.png`, await encodePng({ width, height: size, data }));
}

function costs(w: World, name: string) {
  return [1000, 1, .013].map(stepM => {
    const level = levelOf(w, stepM), mid = 2 ** (level - 1);
    const page = () => makePage(w, 0, level, mid, mid);
    const bytes = (x: object) => Object.values(x).reduce((s: number, v) => s + (ArrayBuffer.isView(v) ? v.byteLength : 0), 0);
    const pageBytes = bytes(page()), sheetBytes = bytes(sheet(w, 0, level, mid * CELLS - 2, mid * CELLS - 2, 70, 70));
    const times = Array.from({ length: 3 }, () => { const start = performance.now(); page(); return performance.now() - start; });
    return { name, level, texelM: texelM(w.radiusM, level), ms: times.sort((a, b) => a - b)[1], pageBytes, sheetBytes };
  });
}

it.runIf(phase === 'after')('measures the same physical scales on generated worlds and on the film ground', async () => {
  mkdirSync('out', { recursive: true });
  const sample = sampleWorlds(200), seen = new Set<string>(), times = [];
  const rows = ['system,body,kind,seed,face,level,baselineM,rmsSecondDifferenceM,empty,maxUnfloodedFraction,meanOpenFraction'];
  console.log(sample.reduce((a, p) => { a[p.kind] = (a[p.kind] ?? 0) + 1; return a; }, {} as Record<string, number>));
  for (const [index, p] of sample.entries()) {
    const map = !seen.has(p.kind), measure = index % 4 === 0;
    if (!map && !measure) continue;
    const w = world(p.land, p.radiusM), face = index % 6;
    if (map) {
      seen.add(p.kind);
      console.log(p.kind, p.system, p.body, p.land.seed, face);
      await picture(w, p.kind, face);
      times.push(...costs(w, p.kind));
    }
    if (!measure) continue;
    for (let level = 0; level <= finestLevel(p.radiusM); level++) {
      const start = CELLS / 2 * 2 ** level - 4, stepM = texelM(p.radiusM, level);
      const patch = sheet(w, face, level, start, start, 9, 9), { h } = patch;
      let unflooded = 0, open = 0;
      if (p.kind === 'lava') {
        const { c } = patch as MadeSheet;
        for (let i = 0; i < h.length; i++) {
          unflooded = Math.max(unflooded, c[i * CHANNELS + C.fresh]!);
          open += c[i * CHANNELS + C.b]! / h.length;
        }
      }
      let sum = 0;
      for (let y = 2; y < 7; y++) for (let x = 2; x < 7; x++) {
        const i = y * 9 + x;
        for (const k of [2, 18]) sum += (h[i + k]! - 2 * h[i]! + h[i - k]!) ** 2;
      }
      const rms = Math.sqrt(sum / 50);
      expect(Number.isFinite(rms)).toBe(true);
      const lava = p.kind === 'lava';
      if (!rms) {
        console.log('flat', p.system, p.body, level, stepM, unflooded, open);
        expect(lava && unflooded === 0, 'Every exposed solid patch needs resolved relief').toBe(true);
      }
      rows.push([p.system, p.body, p.kind, p.land.seed, face, level, stepM * 2, rms, rms === 0,
        lava ? unflooded : '', lava ? open : ''].join(','));
    }
  }
  const film = twoSuns().spheres.find(s => s.id === 'world')!, w = world(film.land!, film.radiusM);
  await picture(w, 'film', 0);
  times.push(...costs(w, 'film'));
  writeFileSync(`out/roughness-${phase}.csv`, rows.join('\n') + '\n');
  writeFileSync(`out/cost-${phase}.json`, JSON.stringify(times, null, 2));
  expect(seen.size).toBeGreaterThanOrEqual(6);
  compare(rows);
}, 600000);

function compare(rows: string[]) {
  const before = readFileSync('out/roughness-before.csv', 'utf8').trim().split('\n');
  expect(before.length).toBe(rows.length);
  const sites = new Set<string>();
  const paired = ['system,body,kind,seed,face,level,baselineM,beforeRmsM,afterRmsM,emptyBefore,emptyAfter,smoothBefore,smoothAfter,maxUnfloodedFraction,meanOpenFraction'];
  // source: a twice differentiable patch has second differences proportional to distance squared.
  // Over two octaves the midpoint exponent between this and a constant slope is 1.5.
  const smooth = (data: string[], i: number, level: number, rmsM: number) =>
    level >= 2 && rmsM * 2 ** (2 * 1.5) <= Number(data[i - 2]!.split(',')[7]);
  for (let i = 1; i < rows.length; i++) {
    const a = before[i]!.split(','), b = rows[i]!.split(',');
    expect(a.slice(0, 7)).toEqual(b.slice(0, 7));
    const level = Number(a[5]), first = Number(a[7]), last = Number(b[7]);
    sites.add(a.slice(0, 5).join(','));
    paired.push([...a.slice(0, 7), first, last, first === 0, last === 0,
      smooth(before, i, level, first), smooth(rows, i, level, last), ...b.slice(9)].join(','));
  }
  expect(sites.size).toBe(50);
  writeFileSync('out/roughness.csv', paired.join('\n') + '\n');
}
