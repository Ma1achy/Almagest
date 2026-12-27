import { findScenario } from '../../src/makers/galaxy/presets'; import { generateProceduralSplats } from '../../src/makers/galaxy/procedural'; import { hiiScene } from '../../src/kinds/nebula/hii-gpu';
import { regionScore, rowShares } from '../../src/engine/volume/hii-light';
const t0 = process.cpuUsage(), ctx = generateProceduralSplats({ ...findScenario('milky_way')!.params }).structureCtx!, a = process.cpuUsage(t0); let u = process.cpuUsage(); const s = hiiScene([{ ctx, kept: 1 }], 0), b = process.cpuUsage(u);
u = process.cpuUsage(); const many = Array.from({ length: 14 }, () => s.regions).flat(); for (let k = 0; k < 20; k++) rowShares(Float64Array.from(many, r => regionScore(r, [k * .01, 0, 0])), 4096); const c = process.cpuUsage(u);
console.log('regions', s.regions.length, 'galaxy s', a.user / 1e6, 'scene s', b.user / 1e6, 'choice over', many.length, 'ms', c.user / 2e4);
