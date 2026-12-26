import { SPILL_RUN_SIZE } from './tile-diagnostics';
import { computePipeline, renderPipeline } from './pipelines';

export interface SceneSources {
  lod: string; cull: string; prefix: string; raster: string;
  exposure: string; tiles: string; sky: string;
}

type Compute = 'lodPipe' | 'cullCountPipe' | 'clearTilesPipe' | 'prefixTilesPipe' | 'scatterTilesPipe'
  | 'shortSortPipe' | 'sortTilesPipe' | 'rasterTilesPipe' | 'spillPipe' | 'autoExpHistPipe' | 'autoExpAdaptPipe'
  | 'sceneTilesPipe' | 'fieldKnotsPipe' | 'fieldTestsPipe' | 'skyCellsPipe' | 'exposeCells';
type Display = 'skyDisplayPipe' | 'displayCells';
export type Programs = Record<Compute, GPUComputePipeline> & Record<Display, GPURenderPipeline> & { skyShaderMod: GPUShaderModule };

export function scenePrograms(device: GPUDevice, format: GPUTextureFormat, compactSort: boolean, sources: SceneSources,
  set: <K extends keyof Programs>(key: K, value: Programs[K]) => void, before?: SceneSources) {
  const work: Promise<void>[] = [];
  const module = (name: keyof SceneSources, label: string) =>
    sources[name] === before?.[name] ? undefined : device.createShaderModule({ label, code: sources[name] });
  const compute = (program: GPUShaderModule | undefined, key: Compute, entryPoint: string, label: string = key, runSize?: number) => {
    if (!program) return;
    const constants = runSize === undefined ? undefined : { RUN_SIZE: runSize };
    const descriptor: GPUComputePipelineDescriptor = { layout: 'auto', compute: { module: program, entryPoint, constants } };
    work.push(computePipeline(device, label, descriptor).then(p => set(key, p)));
  };
  compute(module('lod', 'lod spawn'), 'lodPipe', 'main');
  compute(module('cull', 'tile cull count'), 'cullCountPipe', 'main');
  const prefix = module('prefix', 'tile prefix scatter');
  compute(prefix, 'clearTilesPipe', 'clear_tiles');
  compute(prefix, 'prefixTilesPipe', 'prefix_sum_tiles');
  compute(prefix, 'scatterTilesPipe', 'scatter_tiles');
  const tiles = module('raster', 'tile raster');
  compute(tiles, 'shortSortPipe', 'sort_short');
  compute(tiles, 'sortTilesPipe', 'sort_tiles', 'sortTilesPipe', compactSort ? SPILL_RUN_SIZE : undefined);
  compute(tiles, 'rasterTilesPipe', 'main');
  // source: Safari 26–27 requires distinct modules for two values of RUN_SIZE.
  compute(module('raster', 'tile spill'), 'spillPipe', 'spill_tiles', 'spillPipe', compactSort ? SPILL_RUN_SIZE / 2 : SPILL_RUN_SIZE);
  const exposure = module('exposure', 'auto exposure');
  compute(exposure, 'autoExpHistPipe', 'build_lum_histogram');
  compute(exposure, 'autoExpAdaptPipe', 'adapt_auto_exposure');
  const sky = module('sky', 'sky display'), scene = module('tiles', 'scene tiles');
  compute(scene, 'sceneTilesPipe', 'scene_tiles', 'scene tiles');
  compute(scene, 'fieldKnotsPipe', 'field_knots', 'field knots');
  compute(scene, 'fieldTestsPipe', 'field_tests', 'field tests');
  compute(scene, 'skyCellsPipe', 'sky_cells_pass', 'sky cells');
  if (sky) {
    compute(sky, 'exposeCells', 'expose_cells', 'detector cells');
    set('skyShaderMod', sky);
    const show = (key: Display, label: string, entryPoint: string) => {
      work.push(renderPipeline(device, label, {
        layout: 'auto', vertex: { module: sky, entryPoint: 'vs_main' },
        fragment: { module: sky, entryPoint, targets: [{ format }] },
      }).then(p => set(key, p)));
    };
    show('displayCells', 'skyDisplayPipe cells', 'fs_cells');
    show('skyDisplayPipe', 'skyDisplayPipe', 'fs_display');
  }
  return work;
}
