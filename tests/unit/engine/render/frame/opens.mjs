// node opens.mjs LONGEST_MS HELD: opens the page on a galaxy in the twin, in a process of its own, where no time limit of a test runner cuts in. A program named in HELD, a list in JSON, is never done. Says in JSON whether the picture in light came, and which programs were asked for and drawn with.
import { settings } from '../../../../../tools/cli/session/driver.mjs';
import { keepingDevice } from '../../../../../tools/cli/twin/device.mjs';
import { bareTwin } from '../../../../../tools/cli/twin/page.mjs';

const [longestMs, held] = process.argv.slice(2).map(text => JSON.parse(text)), startMs = performance.now(), chip = keepingDevice('drawn nowhere'), asked = new Set(), drawn = new Set();
for (const make of ['createComputePipelineAsync', 'createRenderPipelineAsync']) {
  const build = chip.device[make];
  chip.device[make] = wanted => { asked.add(wanted.label); return held.includes(wanted.label) ? new Promise(() => {}) : build(wanted); };
}
const encoder = chip.device.createCommandEncoder;
chip.device.createCommandEncoder = () => {
  const made = encoder(), pass = made.beginComputePass;
  return { ...made, beginComputePass: wanted => ({ ...pass(wanted), setPipeline({ label }) { drawn.add(label); } }) };
};
const twin = await bareTwin({ size: '320x180', seed: '1', view: 'interstellar/light' }, settings.define, chip);
while (!drawn.has('Read radiance') && performance.now() - startMs < longestMs) {
  await twin.turn();
  for (const { pipeline } of chip.draws) drawn.add(pipeline);
}
console.log(JSON.stringify({ shown: drawn.has('Read radiance'), tookMs: performance.now() - startMs, asked: [...asked], drawn: [...drawn], faults: twin.faults }));
process.exit(0);
