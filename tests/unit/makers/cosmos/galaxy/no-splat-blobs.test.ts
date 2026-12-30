import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { drawnScene } from '../../../../../src/engine/render/drawn/placement/anchors';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { ClusterFrame } from '../../../../../src/engine/render/points/stellar/cluster-frame.gpu';
import { catalogue } from '../../../../../src/engine/render/points/stellar/cones';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { makeGalaxyPopulation } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { fieldLF } from '../../../../../src/makers/cosmos/galaxy/scene/stellar/luminosity';
import { fieldInput } from '../../../../../src/makers/cosmos/galaxy/subsystems/near/population';
import {
  metaArchetype,
  STELLAR_POINT_FLOATS as STRIDE,
  SourceShape,
  Word,
} from '../../../../../src/makers/cosmos/galaxy/types';

interface Violation {
  readonly file: string;
  readonly reason: string;
}

const ACTIVE_CODE_FILES = [
  'src/makers/cosmos/galaxy/presets/procedural/population.ts',
  'src/makers/cosmos/galaxy/presets/procedural/placements.ts',
  'src/makers/cosmos/galaxy/presets/procedural/heating.ts',
  'src/makers/cosmos/galaxy/presets/procedural/foreground.ts',
  'src/makers/cosmos/galaxy/catalogue/prepare.ts',
  'src/makers/cosmos/galaxy/subsystems/writer.ts',
  'src/makers/cosmos/galaxy/subsystems/hii-nebulae.ts',
  'src/makers/cosmos/galaxy/subsystems/ionised.ts',
  'src/makers/cosmos/galaxy/subsystems/dust/fractal.ts',
  'src/makers/cosmos/galaxy/subsystems/stars/diffuse-stellar.ts',
  'src/makers/cosmos/galaxy/subsystems/stars/diffuse/disc.ts',
  'src/makers/cosmos/galaxy/subsystems/stars/globulars.ts',
  'src/makers/cosmos/galaxy/subsystems/stars/star-clusters.ts',
  'src/makers/cosmos/galaxy/subsystems/near/starfield.ts',
  'src/makers/cosmos/galaxy/subsystems/near/stars.ts',
  'src/makers/cosmos/galaxy/scene/carried.ts',
  'src/makers/cosmos/galaxy/scene/deformation.ts',
  'src/makers/cosmos/galaxy/scene/stellar/cell.ts',
  'src/makers/cosmos/galaxy/scene/stellar/places.ts',
  'src/engine/render/points/stellar/cones.ts',
  'src/engine/render/points/stellar/field.ts',
  'src/engine/render/points/stellar/field.gpu.ts',
  'src/engine/render/points/stellar/groups.gpu.ts',
  'src/engine/render/points/stellar/cluster-frame.gpu.ts',
] as const;

const DRAWN_ANCHOR_FILES = [
  'src/engine/render/drawn/placement/anchors.ts',
  'src/engine/render/drawn/page/anchors.worker.ts',
  'src/engine/render/drawn/page/export.worker.ts',
] as const;

const BLOB_PATTERNS: readonly { readonly re: RegExp; readonly message: string }[] = [
  {
    re: /\bvolumeCell\s*\(|\bwriter\.population\s*\(/,
    message: 'Found volume-blob writer call. Represent old light as a field and clusters/regions as typed records instead.',
  },
  {
    re: /\bVolumeKind\.(STELLAR|CLUSTER)\b/,
    message: 'Found VolumeKind blob archetype in active code. Query stellar laws or typed cluster records instead.',
  },
  {
    re: /\bSplatArchetype\.(DIFFUSE_STELLAR|FRACTAL_DUST|HII_NEBULA|STAR_CLUSTER)\b/,
    message: 'Found volume SplatArchetype in active code. Emit only POINT_STAR records for individual stars.',
  },
  {
    re: /\b(collideDust|emitFractalDustSubsystem)\b/,
    message: 'Found a retired dust-packet maker. Use the shared gas and dust column field.',
  },
  {
    re: /\b(deformSplatRange|writeMappedSplat)\b/,
    message: 'Found retired tidal packet deformation. Place the live point, region or cluster records.',
  },
];

const SHADER_BLOB_PATTERNS: readonly { readonly re: RegExp; readonly message: string }[] = [
  {
    re: /\b(VOLUME_STELLAR|VOLUME_CLUSTER|SplatResidual|conic_row_tile_span_i32|pack_tile_entry|splat_scores)\b/,
    message: 'Found retired splat shader row in point-types.wgsl. Keep only point and camera uniform helpers.',
  },
];

const DRAWN_BLOB_PATTERNS: readonly { readonly re: RegExp; readonly message: string }[] = [
  {
    re: /\bmakeGalaxyPopulation\b|\bg\.foreground\b/,
    message: 'Found splat generator read in hand-drawn anchor placement. Sample places from shared stellar laws instead.',
  },
];

function checkText(file: string, text: string, rules: readonly { readonly re: RegExp; readonly message: string }[]): Violation[] {
  const out: Violation[] = [];
  for (const rule of rules) {
    if (rule.re.test(text)) out.push({ file, reason: rule.message });
  }
  return out;
}

it('keeps retired blob records, writers, dust collisions and shader rows out of active galaxy code', () => {
  expect(existsSync('src/makers/cosmos/galaxy/scene/tides/collision.ts')).toBe(false);
  const violations: Violation[] = [];
  for (const file of ACTIVE_CODE_FILES) {
    violations.push(...checkText(file, readFileSync(file, 'utf8'), BLOB_PATTERNS));
  }
  violations.push(...checkText(
    'src/engine/render/points/point-types.wgsl',
    readFileSync('src/engine/render/points/point-types.wgsl', 'utf8'),
    SHADER_BLOB_PATTERNS,
  ));
  for (const file of DRAWN_ANCHOR_FILES) {
    violations.push(...checkText(file, readFileSync(file, 'utf8'), DRAWN_BLOB_PATTERNS));
  }
  expect(violations).toEqual([]);
});

it('catches planted blob regressions in code, shaders and drawn anchors', () => {
  expect(checkText('planted.ts', 'writer.volumeCell({ archetype: VolumeKind.STELLAR });', BLOB_PATTERNS).length).toBe(2);
  expect(checkText('planted.ts', 'const a = SplatArchetype.FRACTAL_DUST; collideDust(parts);', BLOB_PATTERNS).length).toBe(2);
  expect(checkText('planted.ts', 'emitFractalDustSubsystem(writer, ctx);', BLOB_PATTERNS).length).toBe(1);
  expect(checkText('planted.ts', 'deformSplatRange(buf, words, start, end, map);', BLOB_PATTERNS).length).toBe(1);
  expect(checkText('planted.wgsl', 'const VOLUME_STELLAR = 6u; struct SplatResidual {}', SHADER_BLOB_PATTERNS).length).toBe(1);
  expect(checkText('planted-anchors.ts', 'const g = makeGalaxyPopulation(params); return g.foreground;', DRAWN_BLOB_PATTERNS).length).toBe(1);
});

it('emits zero volume blobs across spiral, barred, elliptical and merger scenes while supplying laws, clusters and anchors', () => {
  for (const name of ['spiral', 'barred', 'elliptical', 'antennae_merger'] as const) {
    const params = { ...PRESETS[name], smallNebulae: false, enableHiiNebulae: false, enableFractalDust: false, nDustEmit: 0 };
    const made = makeGalaxyPopulation(params);
    const points = made.foreground;
    if (points) {
      const words = new Uint32Array(points.buffer, points.byteOffset, points.length);
      for (let i = Word.meta; i < words.length; i += STRIDE) expect(metaArchetype(words[i]!)).toBe(SourceShape.POINT_STAR);
    }
    const roots = catalogue({ structureCtx: made.structureCtx, galaxies: made.galaxies }, fieldLF(0));
    expect(roots.length).toBeGreaterThan(0);
    if (name !== 'antennae_merger') {
      const clusters = new ClusterFrame(made.structureCtx);
      expect(clusters.sources.length).toBeGreaterThan(0);
      clusters.update({ ...defaultCamera(640, 400), orbitDistance: 80, zoom: 6 }, params.seed, 0.01, 4.73, 4);
      expect(clusters.activeCount).toBeGreaterThan(0);
    }
    if (name === 'spiral' || name === 'barred') {
      const nearField = fieldInput(made.structureCtx);
      expect(nearField.light[0]).toBeGreaterThan(0);
    }
    const drawn = drawnScene(params, 1200, 256, 160);
    expect(drawn.anchors.n).toBeGreaterThan(100);
  }
});
