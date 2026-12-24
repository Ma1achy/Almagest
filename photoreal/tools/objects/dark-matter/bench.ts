// The dark matter pass alone, with the renderer's own scene and camera code: quick look rounds without the other pipelines.
import { DarkMatterPass } from '../../../src/photometric/gpu/dark-matter';
import { darkSettings } from '../../../src/photometric/observe/dark-matter-look';
import { findScenario } from '../../../src/photometric/presets';
import { buildDarkScene, type DarkScene } from '../../../src/photometric/scene/dark-matter-scene';
import { bodyColumn, type Vec3 } from '../../../src/photometric/physics/dark-matter';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera } from '../../../src/rosse-core/camera';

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
  if (v.check) {
    // The shader's columns against the double-precision formula, at a grid of pixels, relative to the column plus the scale's low end.
    const read = await pass.readColumns(), eye = cameraEye(camera).map(x => x*last!.scene.kpcPerUnit) as Vec3, r = cameraRotationMatrix(camera), f = cameraFocalPx(camera);
    const off: number[] = [];
    for (let y = 40; y < height-140; y += 61) for (let x = 40; x < width; x += 97) {
      const px = (x+.5-width/2)/f, py = (y+.5-height/2)/f, d = [0, 1, 2].map(i => px*r[i]!+py*r[3+i]!-r[6+i]!), l = Math.hypot(...d), dir = d.map(q => q/l) as Vec3;
      let sum = 0;
      last.scene.bodies.forEach((b, i) => { if (!last!.scene.gas.has(i)) sum += bodyColumn(b, eye, dir)*1e-6; });
      off.push(Math.abs(read.at(x, y)-sum)/(sum+.3));
    }
    off.sort((a, b) => a-b);
    return { pixels: off.length, median: off[off.length>>1], p90: off[Math.floor(.9*off.length)], worst: off[off.length-1] };
  }
  return { drawn: pass.drawn, ms: Math.round(performance.now()-t) };
} });
