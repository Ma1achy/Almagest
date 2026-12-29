import { describe, expect, it } from 'vitest';
import {
  FRAME_RESOURCES,
  LINEAR_TAPS,
  createFrameContext,
  composeDisplayPass,
  displayGraph,
  filterGraph,
  fixtureGraph,
  linearGraph,
  type FrameBindings,
  type FrameContext,
} from '../../src/engine/gpu/frame-graph';
import { PassGraph, type PassDecl, type TimedContext } from '../../src/engine/gpu/pass-graph';

/** Each GPU object is a string tag so a trace reads as the commands encoded. */
function fakeBindings(): FrameBindings {
  const names = [
    'clearTilesPipe', 'clearBg', 'cullCountPipe', 'cullBg', 'prefixTilesPipe', 'prefixBg', 'scatterTilesPipe', 'scatterBg',
    'spillPipe', 'spillBg', 'spillDispatch',
    'shortSortPipe', 'shortSortBg', 'sortTilesPipe', 'sortBg', 'rasterTilesPipe', 'rasterBg',
    'autoExpHistPipe', 'autoExpHistBg', 'autoExpAdaptPipe', 'autoExpAdaptBg',
    'sceneTilesPipe', 'sceneTilesBg', 'fieldKnotsPipe', 'fieldKnotsBg', 'fieldTestsPipe', 'fieldTestsBg', 'skyCellsPipe', 'skyCellsBg', 'skyDisplayPipe', 'skyDisplayBg', 'skyLinearPipe', 'skyLinearBg', 'fgEmissionBuf',
  ];
  const b = Object.fromEntries(names.map((n) => [n, n])) as Record<string, unknown>;
  b.rasterBg = ['rasterBg'];
  // The dust volume encodes its own passes; the trace shows its timed march.
  b.dustVolume = {
    encode: (enc: GPUCommandEncoder, _slots: number, deposit?: GPUComputePassTimestampWrites,
      march?: GPUComputePassTimestampWrites) => {
      enc.beginComputePass({ timestampWrites: deposit }).end();
      enc.beginComputePass({ timestampWrites: march }).end();
      return { deposited: true, marched: true };
    },
  };
  b.body = { scene: null };
  return b as unknown as FrameBindings;
}

function recordingEncoder(trace: string[]): GPUCommandEncoder {
  const ts = (d?: { timestampWrites?: { beginningOfPassWriteIndex?: number } }) =>
    d?.timestampWrites ? ` ts${d.timestampWrites.beginningOfPassWriteIndex! / 2}` : '';
  const pass = {
    setPipeline: (p: unknown) => trace.push(`  pipe ${String(p)}`),
    setBindGroup: (i: number, bg: unknown) => trace.push(`  bg${i} ${String(bg)}`),
    dispatchWorkgroups: (x: number, y?: number, z?: number) =>
      trace.push(`  dispatch ${[x, y, z].filter((v) => v !== undefined).join(',')}`),
    dispatchWorkgroupsIndirect: (buffer: unknown, offset: number) =>
      trace.push(`  indirect ${String(buffer)}@${offset}`),
    executeBundles: (bundles: GPURenderBundle[]) => trace.push('  bundles ' + bundles.join(',')),
    draw: (n: number) => trace.push(`  draw ${n}`),
    end: () => trace.push('  end'),
  };
  return {
    beginComputePass: (d?: GPUComputePassDescriptor) => {
      trace.push(`compute${ts(d)}`);
      return pass;
    },
    beginRenderPass: (d: GPURenderPassDescriptor) => {
      const a = [...d.colorAttachments][0]!;
      trace.push(`render ${String(a.view)} clear a=${(a.clearValue as GPUColorDict).a}${ts(d)}`);
      return pass;
    },
    clearBuffer: (b: unknown) => trace.push(`clearBuffer ${String(b)}`),
    copyTextureToBuffer: (s: GPUTexelCopyTextureInfo, d: GPUTexelCopyBufferInfo, size: GPUExtent3DDict) =>
      trace.push(`copyTextureToBuffer ${String(s.texture)} -> ${String(d.buffer)} row ${d.bytesPerRow} rows ${d.rowsPerImage} ${size.width}x${size.height}`),
    copyBufferToBuffer: (s: unknown, so: number, d: unknown, dof: number, n: number) =>
      trace.push(`copyBufferToBuffer ${String(s)}@${so} -> ${String(d)}@${dof} ${n}`),
  } as unknown as GPUCommandEncoder;
}

function ctx(over: Partial<FrameContext> = {}): FrameContext {
  const c = createFrameContext(
    fakeBindings(),
    (slot, on) => (on ? ({ beginningOfPassWriteIndex: slot * 2 } as GPUComputePassTimestampWrites) : undefined),
    (slot, on) => (on ? ({ beginningOfPassWriteIndex: slot * 2 } as GPURenderPassTimestampWrites) : undefined),
  );
  Object.assign(c, {
    activeSlots: 1000, tilesX: 4, tilesY: 3, numTiles: 12, halfW: 33, halfH: 24, width: 64, height: 48,
  });
  return Object.assign(c, over);
}

const RADIATIVE = [
  'clear-tiles', 'cull-count', 'dust-volume',
  'prefix-tiles', 'scatter-tiles', 'sort-tiles', 'raster-tiles',
  'auto-exposure',
];
const ALL_ON = {
  runAutoExposure: true,
};

describe('frame graphs', () => {
  it.each([0, 1, 64, 65])('dispatches both star passes for only the %i point rows', points => {
    const trace: string[] = [];
    const fieldCount = 4338;
    displayGraph.execute(recordingEncoder(trace), ctx({ fieldCount, activeSlots: points + fieldCount, displayTarget: () => ({} as GPUTextureView) }));
    if (!points) {
      expect(trace).not.toContain('  bg0 cullBg');
      expect(trace).not.toContain('  bg0 scatterBg');
      expect(trace).not.toContain('  bg0 sortBg');
      return;
    }
    const groups = Math.ceil(points / 64);
    expect(trace[trace.indexOf('  bg0 cullBg') + 1]).toBe('  dispatch ' + groups);
    expect(trace[trace.indexOf('  bg0 scatterBg') + 1]).toBe('  dispatch ' + groups + ',32,1');
  });

  it('declare the encode order the renderer had before J2', () => {
    expect(displayGraph.plan(ctx(ALL_ON))).toEqual([
      ...RADIATIVE, 'compose-display',
    ]);
    expect(linearGraph.plan(ctx(ALL_ON))).toEqual([...RADIATIVE, 'compose-linear', 'linear-readback']);
    expect(fixtureGraph.plan(ctx(ALL_ON))).toEqual([...RADIATIVE.slice(0,-1), 'fixture-readback']);
  });

  it('draw a star system round the march, and only when the scene holds one', () => {
    const c = ctx(ALL_ON);
    (c.b.body as { scene: unknown }).scene = {};
    expect(displayGraph.plan(c)).toEqual(RADIATIVE.flatMap(p => p === 'dust-volume' ? ['body-trace', p, 'layer-front'] : [p]).concat('compose-display'));
  });

  it('add the far wings after the meter for an instrument that has them', () => {
    const c = ctx(ALL_ON);
    c.telescope = { hasWings: true } as never;
    c.b.brightExtractArgs = {} as never;
    const plan = displayGraph.plan(c);
    expect(plan.slice(plan.indexOf('auto-exposure'), -1)).toEqual(['auto-exposure', 'telescope-wings']);
    expect(linearGraph.plan(c)).not.toContain('telescope-wings');
  });

  it('skip passes by the same switches as before', () => {
    // Fixture readback: everything optional off.
    expect(fixtureGraph.plan(ctx())).toEqual([
      'clear-tiles', 'cull-count', 'dust-volume', 'prefix-tiles', 'scatter-tiles', 'sort-tiles', 'raster-tiles',
      'fixture-readback',
    ]);
    // No independent lighting or camera-ray integration pass.
    expect(linearGraph.plan(ctx(ALL_ON))).not.toContain('source-lighting');
    expect(linearGraph.plan(ctx(ALL_ON))).not.toContain('god-ray-march');
  });

  it('replays the display bundle only with its original detector bindings', () => {
    const trace: string[] = [];
    const c = ctx({displayTarget: () => 'canvas' as unknown as GPUTextureView});
    c.b.displayBundle = 'display' as unknown as GPURenderBundle;
    composeDisplayPass.encode(recordingEncoder(trace), c);
    expect(trace).toContain('  bundles display');
    trace.length = 0;
    c.b.cells = {expose: 'expose', write: 'write', display: 'cells', read: 'read',
      x: 1, y: 1, phases: 1} as unknown as FrameBindings['cells'];
    composeDisplayPass.encode(recordingEncoder(trace), c);
    expect(trace).not.toContain('  bundles display');
    expect(trace).toContain('  pipe cells');
    expect(trace).toContain('  bg0 read');
  });

  it('encode a full display frame command for command', () => {
    const trace: string[] = [];
    const c = ctx({
      ...ALL_ON,
      tsOn: true,
      tileField: true,
      telescope: {
        scene: { createView: () => 'sky' },
        encode: () => {
          trace.push('telescope');
        },
      } as unknown as FrameContext['telescope'],
      displayTarget: () => 'canvasView' as unknown as GPUTextureView,
    });
    const mask = displayGraph.execute(recordingEncoder(trace), c);
    const cp = (ts: number, pipe: string, bg: string, d: string) =>
      [`compute ts${ts}`, `  pipe ${pipe}`, `  bg0 ${bg}`, `  dispatch ${d}`, '  end'];
    expect(trace).toEqual([
      ...cp(5, 'clearTilesPipe', 'clearBg', '1'),
      ...cp(6, 'cullCountPipe', 'cullBg', '16'),
      'compute ts30', '  end', 'compute ts29', '  end',
      ...cp(9, 'prefixTilesPipe', 'prefixBg', '1'),
      ...cp(10, 'scatterTilesPipe', 'scatterBg', '16,32,1'),
      'compute ts11', '  pipe shortSortPipe', '  bg0 shortSortBg', '  dispatch 4,3', '  pipe sortTilesPipe', '  bg0 sortBg', '  indirect spillDispatch@12', '  end',
      ...cp(12, 'rasterTilesPipe', 'rasterBg', '4,3,4').slice(0, -1),
      '  pipe spillPipe', '  bg0 spillBg', '  indirect spillDispatch@0', '  end',
      ...cp(19, 'fieldTestsPipe', 'fieldTestsBg', '1,1').slice(0, -1),
      ...cp(19, 'fieldKnotsPipe', 'fieldKnotsBg', '256').slice(1, -1),
      ...cp(19, 'skyCellsPipe', 'skyCellsBg', '4,3').slice(1, -1),
      '  pipe sceneTilesPipe', '  bg0 sceneTilesBg', '  dispatch 8,6', '  end',
      'telescope',
      'compute ts18',
      '  pipe autoExpHistPipe', '  bg0 autoExpHistBg', '  dispatch 1,1,1',
      '  pipe autoExpAdaptPipe', '  bg0 autoExpAdaptBg', '  dispatch 1',
      '  end',
      'render canvasView clear a=1 ts16',
      '  pipe skyDisplayPipe', '  bg0 skyDisplayBg', '  draw 3', '  end',
    ]);
    const slots = [5, 6, 9, 10, 11, 12, 13, 16, 18, 19, 29, 30];
    expect(mask).toBe(slots.reduce((m, s) => m | (1 << s), 0));
  });

  it('leave the mask bits of a cached dust pass clear, so its time reads 0', () => {
    const b = fakeBindings() as unknown as { dustVolume: { encode: () => { deposited: boolean; marched: boolean } } };
    b.dustVolume.encode = () => ({ deposited: false, marched: true });
    const mask = displayGraph.execute(
      recordingEncoder([]),
      ctx({ ...ALL_ON, tsOn: true, b: b as unknown as FrameBindings, displayTarget: () => 'v' as unknown as GPUTextureView }),
    );
    expect(mask & (1 << 30)).toBe(0);
    expect(mask & (1 << 29)).not.toBe(0);
  });

  it('record no timestamps and no mask bits when timing is off', () => {
    const trace: string[] = [];
    const mask = displayGraph.execute(
      recordingEncoder(trace),
      ctx({ ...ALL_ON, displayTarget: () => 'v' as unknown as GPUTextureView }),
    );
    expect(mask).toBe(0);
    expect(trace.filter((l) => l.includes(' ts'))).toEqual([]);
  });

  it('end the linear graph in an untimed compose and an aligned copy, and the fixture graph in a buffer copy', () => {
    const linTex = { createView: () => 'linView', toString: () => 'linTex' } as unknown as GPUTexture;
    const trace: string[] = [];
    linearGraph.execute(
      recordingEncoder(trace),
      ctx({ tsOn: true, linearTarget: linTex, linearReadback: { buffer: 'rb' as unknown as GPUBuffer, bytesPerRow: 1024 } }),
    );
    expect(trace.slice(-6)).toEqual([
      'render linView clear a=0',
      '  pipe skyLinearPipe', '  bg0 skyLinearBg', '  draw 3', '  end',
      'copyTextureToBuffer linTex -> rb row 1024 rows 48 64x48',
    ]);
    const fx: string[] = [];
    fixtureGraph.execute(recordingEncoder(fx), ctx({ fixtureReadback: { buffer: 'rb' as unknown as GPUBuffer, bytes: 4096 } }));
    expect(fx.at(-1)).toBe('copyBufferToBuffer fgEmissionBuf@0 -> rb@0 4096');
  });

  it('name the readback taps as graph outputs', () => {
    expect(displayGraph.tap('display').resource).toBe('displayTarget');
    expect(linearGraph.tap('raster').resource).toBe('linearReadback');
    expect(linearGraph.tap('scene').resource).toBe('linearReadback');
    expect(fixtureGraph.tap('fixture-raster').resource).toBe('fixtureReadback');
    // The compose shader's stage word: 1 selects the raster tap, 0 the scene.
    expect(LINEAR_TAPS.raster.stageWord).toBe(1);
    expect(LINEAR_TAPS.scene.stageWord).toBe(0);
  });
});

describe('pass graph validation', () => {
  const noop = (): void => {};
  const p = (name: string, reads: string[], writes: string[]): PassDecl<TimedContext> => ({ name, reads, writes, encode: noop });
  const res = { up: { kind: 'buffer', origin: 'upload' }, a: { kind: 'buffer', origin: 'pass' } } as const;

  it('accepts reads of uploads and of resources written earlier', () => {
    expect(() => new PassGraph('ok', res, [p('w', ['up'], ['a']), p('r', ['a'], [])], { out: { resource: 'a' } })).not.toThrow();
  });

  it.each([
    ['an undeclared resource', [p('w', ['nope'], [])], {}, /undeclared resource 'nope'/],
    ['a read before its writer', [p('r', ['a'], []), p('w', [], ['a'])], {}, /reads 'a' before any pass writes it/],
    ['a duplicate pass', [p('w', [], ['a']), p('w', [], ['a'])], {}, /duplicate pass 'w'/],
    ['a tap nothing writes', [p('r', ['up'], [])], { out: { resource: 'a' } }, /tap 'out' reads 'a'/],
  ])('rejects %s', (_label, passes, taps, msg) => {
    expect(() => new PassGraph<TimedContext>('bad', res, passes, taps as Record<string, { resource: string }>)).toThrow(msg);
  });

  it('adds field spectra to the light returned by the point pass in every filter', () => {
    for (const graph of [displayGraph, linearGraph, fixtureGraph, filterGraph]) {
      const cull = graph.passes.find(p => p.name === 'cull-count')!;
      const volume = graph.passes.find(p => p.name.endsWith('dust-volume'))!;
      expect(cull.reads).not.toContain('fields');
      expect(cull.writes).toContain('dustEmit');
      expect(volume.reads).toEqual(expect.arrayContaining(['points', 'fields', 'dustEmit']));
      expect(volume.writes).toContain('dustEmit');
    }
  });

  it('declares every frame resource it binds', () => {
    for (const g of [displayGraph, linearGraph, fixtureGraph]) {
      for (const pass of g.passes) {
        for (const r of [...pass.reads, ...pass.writes]) expect(FRAME_RESOURCES).toHaveProperty(r);
      }
    }
  });
});
