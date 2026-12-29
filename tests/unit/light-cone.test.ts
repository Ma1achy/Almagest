import { expect, it } from 'vitest';
import { angularDistance, cohorts, fieldTable, neighbours } from '../../src/photometric/deep-field';
import { coneFade, drawnMean, projectCone, sharpReach, skyTravel, sourceShare, unresolvedMean } from '../../src/photometric/light-cone';

const camera = {
  width: 800,
  height: 536,
  focal: 1088065,
  density: 1,
  seed: 628,
  rotation: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
  eye: [0, 0, 101],
};
const catalogue = cohorts.flat();

function sources(view: typeof camera) {
  const table = projectCone(view);
  const objects = new Map<string, number[]>();
  const end = table[4]!;
  for (let i = 4 * table[2]!; i < end; i += 8) {
    const [x, y, scale, idx, , , phase] = table.slice(i, i + 8);
    if (x! < 10 || y! < 10 || x! > view.width - 10 || y! > view.height - 10) continue;
    objects.set(idx + '-' + phase, [x!, y!, scale!, idx!]);
  }
  return objects;
}

it('keeps source identities through tile crossings and gives parallax f B / chi', () => {
  const a = sources(camera);
  const b = sources({ ...camera, eye: [0.001, 0, 101] });
  const moved: number[] = [];
  for (const [id, source] of a) {
    const next = b.get(id);
    if (!next) continue;
    const z = catalogue[(source[3]! - 4) / 2]!.z;
    const expected = (camera.focal * 0.001 * source[2]!) / (angularDistance(z) * (1 + z));
    const shift = source[0]! - next[0]!;
    if (Math.abs(shift - expected) > 0.0001 || next[1] !== source[1])
      throw new Error('Unstable source ' + id);
    moved.push(shift);
  }
  expect(moved.length).toBeGreaterThan(0.97 * a.size);
  expect(moved.length).toBeGreaterThan(3000);
  expect(Math.max(...moved)).toBeGreaterThan(4 * Math.min(...moved));
});

it('retains the same sky at twice the sample rate', () => {
  const a = sources(camera);
  const b = sources({ ...camera, width: 1600, height: 1072, focal: 2 * camera.focal });
  for (const [id, [x, y]] of a) {
    const next = b.get(id);
    if (next?.[0] !== 2 * x! || next?.[1] !== 2 * y!)
      throw new Error('Resolution-dependent source ' + id);
  }
});

it('draws a sparse, camera-independent local environment in kpc', () => {
  let bright = 0;
  for (let seed = 1; seed <= 100; seed++) {
    for (const m of neighbours(seed * 137)) {
      const r = Math.hypot(m.x, m.y, m.z);
      if (r < 22 || r > 2000 || m.re <= 0 || m.re > r) throw new Error('Invalid group profile');
      if (r < 300 && m.mr < -14) bright++;
    }
  }
  expect(bright / 100).toBeGreaterThan(2);
  expect(bright / 100).toBeLessThan(6);
  expect(neighbours(628)).toEqual(neighbours(628));
});

it('keeps the same ordered sources in a rolled crop after rapid repointing', () => {
  const view = {
    ...camera,
    rotation: new Float32Array([.8, .6, 0, .36, -.48, -.8, -.48, .64, -.6]),
    eye: [-48.48, 64.64, -60.6],
  };
  const crop = sources(view);
  expect(crop.size).toBeGreaterThan(3000);
  const wide = sources({ ...view, width: 1200, height: 736 });
  const inside = [...wide].filter(([, [x, y]]) =>
    x! >= 210 && x! < 990 && y! >= 110 && y! < 626);
  expect([...crop.keys()]).toEqual(inside.map(([id]) => id));

  const before = projectCone(view);
  const copy = before.slice();
  projectCone(camera);
  expect(before).toEqual(copy);
  expect(projectCone(view)).toEqual(copy);
});

it('reprojects held sky samples into the tables of a cold start', () => {
  // A slow pan across the seam reuses each strip's run of cells; any order
  // of the same pointings, and a cold cache after a seed change, must agree.
  const pan = Array.from({ length: 9 }, (_, k) => {
    const a = Math.PI + (k - 4) * 2e-4, c = Math.cos(a), s = Math.sin(a);
    return { ...camera, rotation: new Float32Array([c, 0, -s, 0, 1, 0, s, 0, c]), eye: [k * 1e-4, 0, 101] };
  });
  const forward = pan.map(view => projectCone(view));
  expect(forward[4]!.length).toBeGreaterThan(1000);
  projectCone({ ...camera, seed: camera.seed + 1 });
  const cold = projectCone(pan[6]!);
  const backward = [...pan].reverse().map(view => projectCone(view)).reverse();
  expect(cold).toEqual(forward[6]);
  backward.forEach((table, k) => expect(table).toEqual(forward[k]));
});

it('lists for each bin every source whose sharp part reaches it, in the order of the whole list', () => {
  const table = projectCone(camera), [nx, ny, first] = table as unknown as [number, number, number], pitch = 648000 / Math.PI / camera.focal;
  let all = 0, sharp = 0;
  for (let i = 0; i < nx * ny; i++) {
    const [a, n, b, m] = table.slice(4 + 4 * i, 8 + 4 * i) as unknown as [number, number, number, number];
    const x = (i % nx) * 16, y = Math.floor(i / nx) * 16, want: number[] = [];
    for (const entry of table.slice(a, a + n)) {
      const [px, py, scale, idx, , , , support] = table.slice(4 * (first + entry), 4 * (first + entry) + 8) as unknown as number[];
      const s = catalogue[(idx! - 4) / 2]!, reach = Math.min(support!, sharpReach((s.re * scale!) / pitch, s.q, s.n, !!s.irregular));
      if (reach > 0 && Math.abs(px! - Math.max(x, Math.min(x + 16, camera.width, px!))) < reach && Math.abs(py! - Math.max(y, Math.min(y + 16, camera.height, py!))) < reach) want.push(entry);
    }
    const got = Array.from(table.slice(b, b + m));
    expect(got.filter(e => want.includes(e))).toEqual(want);
    all += n; sharp += m;
  }
  expect(sharp).toBeLessThan(all);
});

it('takes a racing sky to its mean light, and a held or rolling one to its sources', () => {
  const D = 20.96, turned = (deg: number, roll = 0) => { const a = deg * Math.PI / 180, r = roll * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = [0, c, s], y = [1, 0, 0], z = [0, -s, c];
    return { ...camera, rotation: new Float64Array([...x.map((v, i) => v * Math.cos(r) + y[i]! * Math.sin(r)), ...y.map((v, i) => v * Math.cos(r) - x[i]! * Math.sin(r)), ...z]), eye: z.map(v => v * D) }; };
  // An orbit turns the sky with the camera: 1/6 degree is 1088065 x .0029 px, four images of 800.
  expect(skyTravel(turned(10), turned(10 + 1 / 6))).toBeGreaterThan(3.5);
  expect(skyTravel(turned(10), turned(10 + 1 / 6))).toBeLessThan(4.5);
  expect(skyTravel(turned(10), turned(10, 5))).toBeLessThan(1e-6);
  expect([0, .1, 1, 5].map(sourceShare)).toEqual([1, 1, 0, 0]);
  expect(sourceShare(.35)).toBeCloseTo(.5, 1);
  const whole = projectCone(camera), half = projectCone(camera, .5), none = projectCone(camera, 0);
  expect(half[3]).toBeCloseTo(whole[3]! / 2, 6); expect(half.slice(4)).toEqual(whole.slice(4)); expect([...none]).toEqual([0, 0, 0, 0]);
});

it('keeps the total light of a racing sky', () => {
  const table = fieldTable(['', '', ''], [.45, .55, .65]), W = 3024, H = 1890, focal = 5e6, D = 20.96, frames = 160, sum = [0, 0, 0];
  for (let k = 0; k < frames; k++) {
    const a = k * .37, b = Math.asin(((k * .618) % 1) * 1.8 - .9), z = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)], x = [-Math.sin(a), Math.cos(a), 0];
    const y = [z[1]! * x[2]! - z[2]! * x[1]!, z[2]! * x[0]! - z[0]! * x[2]!, z[0]! * x[1]! - z[1]! * x[0]!];
    const d = projectCone({ ...camera, width: W, height: H, focal, rotation: new Float64Array([...x, ...y, ...z]), eye: z.map(v => v * D) });
    for (let i = 4 * d[2]!; i < d[4]!; i += 8) if (d[i]! > 0 && d[i + 1]! > 0 && d[i]! < W && d[i + 1]! < H) for (let c = 0; c < 3; c++) sum[c]! += table[4 * d[i + 3]! + c]! * d[i + 2]! ** 2;
  }
  // The brightest galaxies are rare: the mean of 160 frames is good to a few per cent.
  drawnMean(table).forEach((m, c) => expect(sum[c]! / (frames * W * H * (206264.8 / focal) ** 2) / m).toBeCloseTo(1, 1));
  expect(unresolvedMean([1, 1, 1], [2, 3, 4], 1, 0)).toEqual([2, 3, 4]);
  expect(unresolvedMean([1, 1, 1], [2, 3, 4], .5, 1)).toEqual([1, 1, 1]);
  expect(coneFade(W, H, focal, 1)).toBe(1);
}, 60000);
