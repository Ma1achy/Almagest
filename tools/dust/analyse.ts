import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { matchedEdge, catalogueMetrics, gasMetrics, renderMetrics, sightlines } from './dust-metrics';
import { generateGalaxyScene } from '../../src/makers/galaxy/procedural';

const out = process.argv[2]!;
const catalogues: Record<string, ReturnType<typeof catalogueMetrics> & { gas: ReturnType<typeof gasMetrics> }> = {};
const renders: Record<string, unknown> = {};
const pairs: Record<string, { clear: number; dust: number; absorbed: number }> = {};
const scenes = new Map<string, ReturnType<typeof generateGalaxyScene>>();
for (const width of [512, 1920]) {
  const report = JSON.parse(readFileSync(join(out, 'report' + width + '.json'), 'utf8'));
  if (!report.ok || report.gpuWarnings.length) throw Error(JSON.stringify(report.gpuWarnings));
  for (const { id, state, linearShape, linearFluxUnit } of report.results) {
    const { camera, params } = state;
    const data = readFileSync(join(out, id + '.f32'));
    const plane = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
    if (id.startsWith('ir_')) {
      const name = id.slice(id.indexOf('_', 3) + 1);
      const pair = pairs[name] ??= { clear: 0, dust: 0, absorbed: 0 };
      const clear = id.startsWith('ir_clear_');
      pair[clear ? 'clear' : 'dust'] = plane.reduce((a, b) => a + b, 0);
      if (!clear) pair.absorbed = generateGalaxyScene(params, { sampleColumns: true }).absorbedBol1e6Lsun;
      continue;
    }
    if (linearShape[0] !== 1 || linearFluxUnit !== 'dimensionless')
      throw Error('Expected raw optical depth');
    if (!/^(spiral_|base_|s5_|bar_plan|face_891)/.test(id)) continue;
    const key = String(params.seed);
    const scene = scenes.get(key) ?? generateGalaxyScene(params, { sampleColumns: true });
    scenes.set(key, scene);
    if (!catalogues[key]) {
      const cat = catalogueMetrics(scene);
      catalogues[key] = { ...cat, kpcPerUnit: galaxyScale(params), gas: gasMetrics(scene, cat) };
    }
    const cat = catalogues[key]!;
    const r = renderMetrics(plane, camera, scene.structureCtx, cat.hd);
    const catalogueRatio = 'highFraction' in r ? {
      highFraction: (r.highFraction ?? 0) / (cat.edge.highFraction ?? 0),
      coverage: (r.coverage ?? 0) / (cat.edge.coverage ?? 0),
    } : undefined;
    const matched = id === 'spiral_edgeon' ? matchedEdge(scene, camera, cat.hd) : null;
    const matchedRatio = matched && 'highFraction' in r ? {
      highFraction: (r.highFraction ?? 0) / (matched.highFraction ?? 0),
      coverage: (r.coverage ?? 0) / (matched.coverage ?? 0),
    } : undefined;
    renders[id] = { catalogue: key, ...r, catalogueRatio, matchedRatio,
      sightlines: camera.mode === 'fly' ? sightlines(scene, camera) : undefined };
  }
}
// S0 reports nMgy per pixel. This raw quotient still compares a bolometric
// luminosity to a sum of band flux densities and cannot certify energy balance.
const ir = Object.values(pairs);
const irRenderClosure = ir.length ? ir.reduce((s, p) => s + p.absorbed, 0) /
  ir.reduce((s, p) => s + p.clear - p.dust, 0) : null;
writeFileSync(join(out, 'metrics.json'), JSON.stringify({ catalogues, renders, irRenderClosure, pairs }, null, 2) + '\n');
