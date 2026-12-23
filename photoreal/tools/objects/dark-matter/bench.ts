// The dark matter pass alone, with the renderer's own scene and camera code: quick look rounds without the other pipelines.
import { DarkMatterPass } from '../../../src/photometric/gpu/dark-matter';
import { darkSettings } from '../../../src/photometric/observe/dark-matter-look';
import { findScenario } from '../../../src/photometric/presets';
import { buildDarkScene, type DarkScene } from '../../../src/photometric/scene/dark-matter-scene';
import { defaultCamera } from '../../../src/rosse-core/camera';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const adapter = await navigator.gpu.requestAdapter(), device = await adapter!.requestDevice();
device.addEventListener('uncapturederror', e => console.error(e.error.message));
const context = canvas.getContext('webgpu')!, format = navigator.gpu.getPreferredCanvasFormat();
context.configure({ device, format });
const pass = new DarkMatterPass(device);
let last: { key: string; scene: DarkScene } | undefined;
Object.assign(window, { __shoot: async (v: any) => {
  const params = { ...findScenario(v.scenario ?? 'milky_way').params, kpcPerUnit: v.k, ...v.params }, web = darkSettings(v.obs).web;
  const key = JSON.stringify([params, v.obs.darkMatterPlace, v.obs.darkMatterClumps, web]);
  if (last?.key !== key) last = { key, scene: buildDarkScene(params, { place: v.obs.darkMatterPlace, clumps: v.obs.darkMatterClumps, web }) };
  const [width, height] = v.size, camera = { ...defaultCamera(width, height), ...v.pose, mode: 'fly' as const };
  canvas.width = width; canvas.height = height;
  const enc = device.createCommandEncoder();
  pass.encode(enc, context.getCurrentTexture().createView(), format, last.scene, camera, v.obs, true);
  device.queue.submit([enc.finish()]);
  const t = performance.now();
  await device.queue.onSubmittedWorkDone();
  return { drawn: pass.drawn, ms: Math.round(performance.now()-t) };
} });
