// npx vite-node tools/measure/instruments/kernels.ts OUTPUT_DIR
// Write each job's band kernels on the product grid (float64 planes + JSON),
// so audit.py can measure FWHM and encircled energy without a GPU.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHYSICAL_CAMERA_PRESETS } from '../../../src/engine/run/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../../src/makers/cosmos/galaxy/spectrum/survey-presets.gen';
import { bandKernel } from '../../../src/engine/render/camera/telescope/optics/psf';
import { jobs } from './jobs.mjs';

const out = process.argv[2]!;
mkdirSync(out, { recursive: true });
const index: Record<string, unknown> = {};
for (const job of jobs) {
  const camera = PHYSICAL_CAMERA_PRESETS[job.camera as keyof typeof PHYSICAL_CAMERA_PRESETS];
  const survey = SURVEY_PRESETS[job.survey as keyof typeof SURVEY_PRESETS];
  const waves = survey.wavelengthsUm;
  const shortest = Math.min(...waves), longest = Math.max(...waves);
  index[job.id] = survey.bandIds.map((band, c) => {
    const k = bandKernel(camera, waves[c]!, job.scale, 255, shortest, false, longest);
    const file = `${job.id}-k${c}.f64`;
    writeFileSync(join(out, file), Buffer.from(k.flux.buffer));
    return { band, um: waves[c], radius: k.radius, file, scale: job.scale };
  });
}
writeFileSync(join(out, 'kernels.json'), JSON.stringify(index, null, 1));
