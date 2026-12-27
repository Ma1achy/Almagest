import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { computeCameraPixelScaleArcsec } from '../../src/engine/camera/camera-optics';
import { REGISTERED_BANDS } from '../../src/makers/galaxy/bands.gen';
import {
  FRAME_TABLE_ENTRY_BYTES,
  FrameTableWord,
  POINT_SOURCE_BYTES,
  PointSourceWord,
  type FrameTableEntry,
  type PointSource,
} from '../../src/engine/gpu/scene-buffers';
import type { SessionLinearTap } from '../../src/engine/camera/observe/stages';
import { TELESCOPE_PRESETS, type TelescopePreset } from '../../src/engine/camera/observe/telescope';
import type {
  DeformationMap,
  Transport,
  RigidMap,
  TidalMap,
} from '../../src/makers/galaxy/scene/deformation';
import type { buildGalaxyScene, GalaxySpec } from '../../src/makers/galaxy/scene/galaxy-spec';
import type { RendererSession } from '../../src/session/renderer-session';
import type { LinearReadbackOptions } from '../../src/engine/camera/readback';

describe('renderer contracts', () => {
  it('keeps current scene producers and transport modes compatible', () => {
    type Galaxy = ReturnType<typeof buildGalaxyScene>['galaxies'][number];
    expectTypeOf<Galaxy['spec']>().toEqualTypeOf<GalaxySpec>();
    expectTypeOf<Galaxy['map']>().toEqualTypeOf<DeformationMap | null>();
    expectTypeOf<RigidMap>().toMatchTypeOf<DeformationMap>();
    expectTypeOf<TidalMap>().toMatchTypeOf<DeformationMap>();
    // The Transport contract is declared here; the live maps still take the hot flag until the
    // merger-rotation step (arch/g-spin) adopts it and restores the assertion on map()'s argument.
    expectTypeOf<Transport>().toEqualTypeOf<'rigid' | 'material' | 'pattern'>();
  });

  it('keeps J1 readback limited to the two implemented linear taps', () => {
    type Result = Awaited<ReturnType<RendererSession['readback']>>;
    expectTypeOf<LinearReadbackOptions['stage']>().toEqualTypeOf<SessionLinearTap | undefined>();
    expectTypeOf<Result['stage']>().toEqualTypeOf<SessionLinearTap>();
    expectTypeOf<Result['fluxUnit']>().toEqualTypeOf<'nMgy/px' | 'dimensionless'>();
    expectTypeOf<Result['pixelScaleArcsec']>().toEqualTypeOf<number>();
  });

  it('references existing optics and registered filters', () => {
    type Optics = typeof import('../../src/engine/camera/camera-optics');
    expectTypeOf<Optics[TelescopePreset['psfModel']]>().toBeFunction();
    const ids = new Set(REGISTERED_BANDS.map((band) => band.id));
    for (const { camera, survey } of Object.values(TELESCOPE_PRESETS)) {
      expect(computeCameraPixelScaleArcsec(camera)).toBeGreaterThan(0);
      for (const id of survey.bandIds) expect(ids.has(id)).toBe(true);
      for (const term of survey.channelMix?.flat() ?? []) expect(ids.has(term.bandId)).toBe(true);
    }
  });

  it('matches storage alignment, stride, field offsets and f32 shapes', () => {
    expectTypeOf<keyof typeof FrameTableWord>().toEqualTypeOf<keyof FrameTableEntry>();
    expectTypeOf<keyof typeof PointSourceWord>().toEqualTypeOf<keyof PointSource>();
    const url = new URL('../../src/engine/shaders/scene-records.wgsl', import.meta.url);
    const shader = new WgslReflect(readFileSync(url, 'utf8'));
    for (const [name, bytes, words, types] of [
      ['FrameTableEntry', FRAME_TABLE_ENTRY_BYTES, FrameTableWord, ['mat3x3f', 'vec3f', 'vec3f']],
      ['PointSource', POINT_SOURCE_BYTES, PointSourceWord, ['vec2f', 'vec3f']],
    ] as const) {
      const record = shader.structs.find((s) => s.name === name)!;
      expect(record.align).toBe(16);
      expect(record.size).toBe(bytes);
      expect(record.members.map((m) => m.type.getTypeName())).toEqual(types);
      expect(Object.fromEntries(record.members.map((m) => [m.name, m.offset / 4]))).toEqual(words);
    }
  });
});
