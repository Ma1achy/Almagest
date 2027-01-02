import { packMaterial } from '../../../../../src/engine/render/matter/row';
import { it, expect } from 'vitest';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { rockWall, mesh, tilesOf } from '../../../../../src/kinds/land/rock-wall/world';
import { laidThings } from '../../../../../src/kinds/land/crag-pieces/world';
import { scenes } from '../../../../../src/kinds/land/crag-pieces/scenes';
import { substance } from '../../../../../src/core/physics/matter/substances';

it('keeps wall material and snow separate from the shape at either resolution', () => {
  const tiles = tilesOf('valley');
  const snowy = tiles.find(t => t.snow > 0)!;
  const row = rockWall.fixed(snowy);
  expect(row).toMatchObject({ mat: KINDS.limestone(), cover: KINDS.snow(), snow: snowy.snow });
  const words = mesh(snowy, 10).words.filter((_, i) => i % 5 === 4);
  expect(words.some(x => x >>> 24)).toBe(true);
  expect(words.every(x => !(x & 0xffffff))).toBe(true);
  expect(rockWall.fixed({ ...snowy, maker: 'falls curtain' })).toMatchObject({
    mat: { sub: ['quartz', 'albite', 'orthoclase', 'biotite'].map(substance), share: [.3, .3, .2, .2] },
  });
  expect(rockWall.fixed({ ...snowy, maker: 'falls plunge' })).toMatchObject({ mat: KINDS.basalt() });
}, 120000);

it('uses real substances for the leaves and stones laid by the crag maker', () => {
  const tree = scenes[0]!.items[0]!.data;
  expect(laidThings.fixed(tree)).toMatchObject({ mat: KINDS.leaf() });
  expect(laidThings.fixed({ ...tree, leaf: false })).toMatchObject({ mat: KINDS.limestone() });
});

it('binds the single rock of each loose stone bed at every shape level', async () => {
  const { groundPieces, bodies, POINT_WORDS } = await import('../../../../../src/kinds/land/ground-pieces/world');
  const patch = { widthM: 1, reachM: 1, seenM: 1, size: 0, shape: -1, dust: [0,0,0,0] as const, bare: true };
  for (const [maker, recipe] of [['valley', KINDS.limestone], ['tor', KINDS.granite], ['columns', KINDS.basalt],
    ['salt', KINDS['salt crust']], ['europa', KINDS.ice]] as const) {
    const row = groundPieces.fixed({ ...patch, maker });
    expect(row).toMatchObject({ keyed: 1, mat: recipe() });
    expect(packMaterial(row.mat)).toEqual(packMaterial(recipe()));
  }
  const valley = bodies('valley', 0, 1).words;
  for (let i = 2 + POINT_WORDS - 1; i < valley.length; i += POINT_WORDS) expect(valley[i]).toBe(0);
  const mixed = groundPieces.fixed({ ...patch, maker: 'moon' });
  expect(mixed.keyed).toBe(0);
  expect(mixed.mat.sub).toEqual(['maker sample 1','maker sample 2','maker sample 3','maker dark'].map(substance));
  expect(packMaterial(mixed.mat)).toHaveLength(packMaterial(KINDS.granite()).length);
});
