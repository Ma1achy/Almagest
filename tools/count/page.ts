import { Engine } from '../../src/measure/engine';
import { drawOffscreen } from '../../src/measure/offscreen';
import { SCENES } from '../../src/measure/scenes';
type Any = any;
let engine: Any;
const g = globalThis as Any, say = (s: string) => console.log(`[count] ${s}`), t0 = performance.now(), at = () => `${((performance.now() - t0) / 1000).toFixed(0)} s`;
const vol = () => engine.session.renderer.resources?.dustVolume;
async function idle() { await engine.device.queue.onSubmittedWorkDone(); await new Promise(r => setTimeout(r, 0)); }
async function open(w: number, h: number) {
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement; canvas.width = w; canvas.height = h; drawOffscreen();
  engine = await Engine.open(canvas, w, h); engine.device.addEventListener('uncapturederror', (e: Any) => console.error(e.error.message)); engine.device.lost.then((l: Any) => console.error('device lost', l.message)); say(`open ${at()}`);
}
/** view: { scene, camera?, obs?, params? } */
async function view(v: Any, size: number[], settleMs: number, words: number) {
  const base = SCENES.find(s => s.id === v.scene)!, scene = { ...base, start: v.pose ?? base.start, params: { ...base.params, ...v.params }, obs: { enableDeepField: false, enableForegroundStars: false, ...base.obs, ...v.obs }, galaxies: undefined };
  const why = await engine.load(scene); if (why) return { why }; say(`loaded ${at()}`);
  if (v.camera) { const s = engine.session; for (const k of Object.keys(v.camera)) s.camera[k] = v.camera[k]; s.setCamera({ width: size[0], height: size[1] }); s.markDirty(); }
  const real = Date.now(); let shown = Date.now(), n = 0, drawn = 0, quiet = 0, last = 0;
  while (Date.now() - real < settleMs) {
    if (n > 40 && vol() && (!vol().ksPipes || !vol().vt?.active) && Date.now() - shown < 15000) { await new Promise(r => setTimeout(r, 500)); if (Date.now() - last > 20000) { last = Date.now(); say(`${at()} waits for the kernels`); } continue; }
    engine.extraMs += 1000 / 60; let r = ''; try { engine.session.markDirty(); r = engine.draw(); } catch (e) { return { why: String(e) }; } if (r === 'drawn') drawn++; n++; await idle(); shown = Date.now();
    const d = vol(); if (d) d.closure.on = false; const ok = !!d?.vt?.settled && !!d.ksPipes && g.__dustFieldReady !== false;
    if (Date.now() - last > 20000) { last = Date.now(); say(`${at()} frames ${n} drawn ${drawn} volume ${!!d} pipes ${!!d?.ksPipes} settled ${d?.vt?.settled} hii ${d?.vt?.hii?.waiting} sum ${d?.vt?.sum?.busy} shells ${d?.vt?.shells?.waiting} pn ${d?.vt?.pn?.pending} trouble ${d?.vt?.trouble ?? ''} galaxies ${d?.vt?.galaxies} scene ${d?.vt?.sceneKey?.slice?.(0, 20)} building ${d?.vt?.building?.slice?.(0, 20)} active ${d?.vt?.active} enabled ${d?.enabled}`); }
    quiet = ok && r === 'drawn' ? quiet + 1 : quiet; if (quiet > 3) break;
  }
  const settled = quiet > 3, d = vol(); if (!d?.vt) return { why: 'no volume' };
  const report = await engine.session.renderer.marchReport(async () => { d.restartMean(); for (let k = 0; k < 400; k++) { engine.session.markDirty(); engine.extraMs += 1000 / 60; const r = engine.draw(); await idle(); if (r === 'drawn') break; } });
  say(`counted ${at()} ${JSON.stringify(report)}`);
  const stats = d.vt.stats as GPUBuffer, dev = engine.device as GPUDevice, b = dev.createBuffer({ size: stats.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyBufferToBuffer(stats, 0, b, 0, stats.size); dev.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(b.getMappedRange()).slice(48), parts: string[] = []; b.destroy(); for (let i = 0; i < bytes.length; i += 24576) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  const sys = d.vt.scene, prims = sys?.primCount; return { settled, report, halfW: d.halfW, halfH: d.halfH, froxel: d.regionTex ? [d.regionTex.width, d.regionTex.height, d.regionTex.depthOrArrayLayers] : null, prims, hidden: [...(d.hidden ?? [])], camera: engine.session.camera, acc: d.accFrames, data: parts.join('') };
}
g.marchCount = { open, view };
