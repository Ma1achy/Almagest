import { scenePrograms, type Programs, type SceneSources } from '../../src/engine/gpu/scene-programs';
import { computePipeline } from '../../src/engine/gpu/pipelines';
import type { RenderResources } from '../../src/engine/renderer';
import { withFlow } from '../../src/engine/volume/flow-wgsl';
import { bentStars } from '../../src/engine/light/lens/stars';
import { checked } from './shader-edit';
import type { Edit } from './hot';

export async function stageScene(device: GPUDevice, edit: Edit, resources: RenderResources, before: SceneSources, next: SceneSources) {
  const { probe, finish } = checked(device, edit);
  const programs: Partial<Programs> = {}, format = resources['format'];
  const work = scenePrograms(probe, format, resources['owner'].compactSort, next,
    (key, value) => { programs[key] = value; }, before);
  if (!work.length) return;
  const cull = (lines: boolean) => lines ? withFlow(next.cull) : next.cull;
  const variants = resources['cullPipes'].slice();
  if (next.cull !== before.cull) {
    variants.forEach((_, i) => {
      if (!i) return;
      const base = cull(Boolean(i % 2)), code = i < 2 ? base : bentStars(base);
      const module = probe.createShaderModule({ label: 'tile cull count', code });
      work.push(computePipeline(probe, 'cullCountPipe', { layout: 'auto', compute: { module, entryPoint: 'main' } }).then(p => { variants[i] = p; }));
    });
  }
  await finish(work);
  if (resources['format'] !== format) throw Error('The output format changed during this edit');
  return () => {
    if (programs.cullCountPipe) {
      const at = Number(resources['cullReadsLines']) + 2 * Number(resources['cullBends']);
      variants[0] = programs.cullCountPipe;
      resources['cullPipes'] = variants;
      resources['cullCode'] = cull;
      programs.cullCountPipe = variants[at]!;
    }
    Object.assign(resources, programs);
    if (programs.skyShaderMod) {
      resources['skyLinearPipe'] = null;
      resources['opticsPipe'] = undefined;
    }
    resources['invalidateBindGroups']();
    resources['renew']();
  };
}
