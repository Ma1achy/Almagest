import { expect, it } from 'vitest';
import { angularDistance, cohorts, neighbours } from '../../src/photometric/deep-field';
import { projectCone } from '../../src/photometric/light-cone';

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

it('assigns deflected rays in each 8x8 bundle to distinct bin parity slots', () => {
  // Test the screen-space bound used by field-tiles, including lens centres
  // on tile corners, far off axis and across a partially filled edge tile.
  let four = false;
  for (const pitch of [.0001, .01387, .04097, .349]) {
    for (const [cx, cy] of [[0, 0], [16, 16], [35.25, 11.75], [-500, 450], [3024, 1890]] as const) {
      for (let y = 0; y < 51; y += 8) for (let x = 0; x < 59; x += 8) {
        const slots = new Map<number, number>();
        for (let j = y; j < y + 8; j++) for (let i = x; i < x + 8; i++) {
          const dx = (i + .5 - cx) * pitch, dy = (j + .5 - cy) * pitch;
          const scale = .5 / (pitch * Math.sqrt(dx * dx + dy * dy + 4));
          const u = Math.floor((i + .5 - scale * dx) / 16);
          const v = Math.floor((j + .5 - scale * dy) / 16);
          if (u < 0 || v < 0 || u >= 4 || v >= 4) continue;
          const slot = u % 2 + 2 * (v % 2);
          const index = 1 + u + 4 * v;
          if (slots.has(slot) && slots.get(slot) !== index) throw Error('Aliased deep-field bins');
          slots.set(slot, index);
        }
        four ||= slots.size === 4;
      }
    }
  }
  expect(four).toBe(true);
});
