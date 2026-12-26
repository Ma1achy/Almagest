import { generateProceduralSplats, PRESETS } from '../../src/makers/galaxy/procedural';
import { createHash } from 'node:crypto';
for (const preset of [PRESETS.spiral, PRESETS.edge_on, PRESETS.barred]) {
  const p = { ...preset, qualityTier: 'desktop_96k' as const };
  const draw = () => generateProceduralSplats(p);
  const hash = (scene: ReturnType<typeof draw>) => createHash('sha256').update(new Uint8Array(scene.splats.buffer)).digest('hex');
  const first = hash(draw());
  const times = Array.from({ length: 11 }, () => {
    const start = performance.now();
    const scene = draw();
    const ms = performance.now() - start;
    if (hash(scene) !== first) throw Error('Non-deterministic replay');
    return ms;
  });
  console.log(p.seed, first, times.sort((x, y) => x - y)[5], times);
}
