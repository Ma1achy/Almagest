import { expect, it } from 'vitest';
import { childOf } from '../../../../../../../src/core/random/chain';
import { CELLS, STORE, direction, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import { FlatScene } from '../../../../../../../src/engine/render/debug-picture/scene';
import { formOf, reach as formReach, type SmallBody } from '../../../../../../../src/makers/cosmos/small-bodies/form';
import { stuffOf } from '../../../../../../../src/makers/cosmos/small-bodies/substance';
import { PAINTED } from '../../../../../../../src/makers/land/planet-sites/land/paint';
import type { Land } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { Page } from '../../../../../../../src/makers/land/planet-sites/land/pack';
import { groundSamples } from '../../../../../../../src/kinds/land/planet/land/page/samples';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { Underlay } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import { FlatGround, SIDE, patchMesh, type Patch } from '../../../../../../../src/session/things/ground';
import { key, over, patchFrom, picture, twiceAndNever } from './under';

function findTwoLobeComet(radiusM = 2200): SmallBody {
  for (let i = 0; i < 50; i++) {
    const b: SmallBody = {
      seed: childOf(19, 'world', i),
      radiusM,
      massKg: (4 / 3) * Math.PI * radiusM ** 3 * 500,
      dayS: 14 * 3600,
      ageGyr: 4.0,
      from: 'comet',
      icy: true,
    };
    if (formOf(b).sort === 'two lobes') return b;
  }
  throw new Error('Expected a two-lobe comet within 50 seeds');
}

it('never inverts coarse patches through the centre on a deeply waisted small world', () => {
  const radiusM = 600;
  const under = new Underlay(16);
  const face = 0;
  const meshAt = (level: number, neckScale: number, bulgeScale: number) => {
    const pts: [number, number, number][] = [];
    for (let y = 0; y <= SIDE; y++) for (let x = 0; x <= SIDE; x++) {
      const d = direction(face, nodeAt(level, x * CELLS / SIDE), nodeAt(level, y * CELLS / SIDE));
      const r = radiusM * (x === 0 && y === 0 ? neckScale : bulgeScale);
      pts.push([d[0] * r, d[1] * r, d[2] * r]);
    }
    return pts;
  };
  const levels = [
    meshAt(0, 0.25, 1.8),
    meshAt(1, 0.20, 1.6),
    meshAt(2, 0.16, 1.4),
    meshAt(3, 0.12, 1.2),
    meshAt(4, 0.08, 1.0),
  ];
  for (let l = 1; l < levels.length; l++) under.set(l, face, 0, 0, levels[l]!, levels[l - 1]!);
  under.begin([0, 1, 2, 3, 4]);
  for (let l = levels.length - 1; l >= 0; l--) under.draw(l, l - 1, 0, 0, 2 * radiusM / (CELLS * 2 ** l));
  for (let l = 0; l < levels.length; l++) {
    const lowered = under.mesh(l, levels[l]!);
    for (let n = 0; n < lowered.length; n++) {
      const orig = levels[l]![n]!, p = lowered[n]!;
      expect(p[0] * orig[0] + p[1] * orig[1] + p[2] * orig[2], `level ${l} node ${n} inverted`).toBeGreaterThan(0);
    }
  }
});

it('draws every place of a two-lobe comet once and no patch turned inside out when landed on it', () => {
  const comet = findTwoLobeComet(2200);
  const form = formOf(comet);
  const land: Land = {
    seed: comet.seed % 1e6 | 0,
    gravity: 6.6743e-11 * comet.massKg / comet.radiusM ** 2,
    oldestGyr: comet.ageGyr,
    small: { body: comet, stuff: stuffOf(comet, 110) },
  };
  const at: [number, number, number] = [0.6, 0.5, 0.6244998];
  const height = (face: number, _level: number, u: number, v: number) => {
    const d = direction(face, u, v);
    return comet.radiusM * (formReach(form, d) - 1) + 40 * Math.sin(12 * d[0]) * Math.cos(13 * d[1]) * Math.sin(11 * d[2]);
  };
  const hAt = comet.radiusM * (formReach(form, at) - 1) + 40 * Math.sin(12 * at[0]) * Math.cos(13 * at[1]) * Math.sin(11 * at[2]);
  const view = over(at, hAt + 1.7, comet.radiusM);
  const made = new Map<string, Patch>();
  const maker: PageMaker<Patch> = {
    stop() {},
    ask(job, done) {
      const name = job as unknown as PageName;
      const k = key(name);
      const patch = made.get(k) ?? patchFrom(height, name);
      made.set(k, patch);
      done(patch, 0);
    },
  };
  const ground = new FlatGround(land, comet.radiusM, () => {}, maker);
  let drawn = picture(ground, view);
  // source: session/things/ground.ts, an eye at rest asks for finer ground one picture after the first quiet one
  for (let i = 0, quiet = 0; i < 40 && quiet < 3; i++) {
    drawn = picture(ground, view);
    quiet = ground.late ? 0 : quiet + 1;
  }
  const out = new FlatScene();
  ground.draw(out, 0, view);
  expect(ground.late).toBe(0);
  for (const { name, points } of drawn.values()) {
    for (let y = 0, n = 0; y <= SIDE; y++) for (let x = 0; x <= SIDE; x++, n++) {
      const d = direction(name.face, nodeAt(name.level, name.i * CELLS + x * CELLS / SIDE), nodeAt(name.level, name.j * CELLS + y * CELLS / SIDE));
      const p = points[n]!;
      expect(p[0] * d[0] + p[1] * d[1] + p[2] * d[2], `patch ${key(name)} inverted`).toBeGreaterThan(0);
    }
  }
  const { twice, never } = twiceAndNever(drawn);
  expect([twice, never]).toEqual([[], []]);
  ground.close();
});

it('keeps keyed material shares for painted pages instead of dropping back to one flat colour', () => {
  const n = STORE * STORE;
  const page: Page = {
    height: new Float32Array(2 * n),
    share: new Uint8Array(4 * n),
    state: new Uint8Array(4 * n),
    cover: new Uint8Array(4 * n),
    horizon: new Int8Array(1),
    midM: 0, lowM: 0, highM: 0, steepest: 0,
    names: [PAINTED, 0, 0, 0, 0],
    rest: new Float32Array(0),
  };
  for (let k = 0; k < n; k++) page.share[4 * k + 3] = (k % 2 === 0 ? 12 : 2) << 4;
  const land: Land = { seed: 1, gravity: 1.6, oldestGyr: 4, made: 'earth' };
  const tile = { face: 0, level: 0, i: 0, j: 0 };
  const points = patchMesh(5e5, tile, page);
  const samples = groundSamples(land, 5e5, tile, page, points);
  expect(samples.names.length).toBeGreaterThan(0);
  const sum = samples.shares.reduce((a, b) => a + b, 0);
  expect(sum).toBeCloseTo(points.length, 5);
});
