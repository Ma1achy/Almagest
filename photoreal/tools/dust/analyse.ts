import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalogueMetrics, renderMetrics } from '../../src/photometric/dust-metrics';
import { generateProceduralSplats } from '../../src/photometric/procedural';

const out = process.argv[2]!;
const catalogues: Record<string, ReturnType<typeof catalogueMetrics>> = {};
const renders: Record<string, unknown> = {};
for (const width of [512, 1920]) {
  const report = JSON.parse(readFileSync(join(out, 'report' + width + '.json'), 'utf8'));
  if (!report.ok || report.gpuWarnings.length) throw Error(JSON.stringify(report.gpuWarnings));
  for (const { id, state, linearShape, linearFluxUnit } of report.results) {
    if (linearShape[0] !== 1 || linearFluxUnit !== 'dimensionless')
      throw Error('Expected raw optical depth');
    if (!/^(spiral_|base_|s5_)/.test(id)) continue;
    const { camera, params } = state;
    const scene = generateProceduralSplats(params);
    const key = String(params.seed);
    const cat = (catalogues[key] ??= catalogueMetrics(scene));
    const data = readFileSync(join(out, id + '.f32'));
    const tau = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
    renders[id] = { catalogue: key, ...renderMetrics(tau, camera, scene.structureCtx, cat.hd) };
  }
}
writeFileSync(join(out, 'metrics.json'), JSON.stringify({ catalogues, renders }, null, 2) + '\n');
