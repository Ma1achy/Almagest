import { pageUrl } from '../../src/ui/agent-verbs.mjs';
import { waitForEngine } from './preview.mjs';
import { filmPath } from './batch.mjs';
import { recordDevice, timeJobs, recordTables, watchPipelines } from './record.mjs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { permitted } from './guard.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { softBrowser, chipBrowser } from '../soft-browser.mjs';
import { acquireLock } from '../perf/lib.mjs';
import { buildId, guardPage, probe } from '../gpu-safe/guard.mjs';
import { handMarch } from '../gpu-safe/hook.mjs';
import { parse, usage } from '../../src/ui/verbs.mjs';

const dimensions = size => {
  const [width, height] = size.split('x').map(Number);
  return { width, height };
};
const timeout = flags => 1000 * Number(flags.within ?? 180);
export async function startPage(on, flags, settings) {
  const chip = on === 'chip', started = performance.now();
  const target=typeof flags.page==='string' ? pageUrl(flags.page) : null;
  if (target && chip) usage('Use software for a published build');
  const lock = chip && await acquireLock(permitted());
  const size = dimensions(flags.size ?? (chip ? '756x426' : '256x256'));
  let server, browser, guard, closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    try { await guard?.finish(); }
    finally {
      try { await browser?.close(); await server?.close(); }
      finally { if (lock) { lock.release(); process.off('exit', lock.release); } }
    }
  };
  if (lock) process.once('exit', lock.release);
  try {
    if (!target || target==='local') {
    server = await createServer({ ...settings, plugins:target ? [] : [...chip ? [handMarch()] : [], {
      name:'local-cli', enforce:'pre',
      transform(code,id) {
        if (id.split('?')[0].endsWith('/src/engine/table.ts')) return recordTables(code);
        if (id.split('?')[0].endsWith('/src/kinds/worker.ts')) return code + '\n(' + timeJobs.toString() + ')(self);';
        if (id.endsWith('/src/main.ts')) return `
          import { RendererSession } from './session/renderer-session';
          import { drawOffscreen } from './app/measure/offscreen';
          if (!globalThis.paced) drawOffscreen();
          const create = RendererSession.create;
          RendererSession.create = async (...args) => {
            const session = await create(...args);
            session.scriptedRafActive = true;
            return session;
          };
        ` + code;
      },
    }], server: { ...settings.server, port: 5173, ws:true } });
    await server.listen();
    }
    const url = server ? server.resolvedUrls.local[0] : target;
    browser = chip ? await chipBrowser(chromium) : await softBrowser(chromium);
    const page = await browser.newPage({ serviceWorkers:'block', viewport: chip ? {width:256,height:256} : size, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
    page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0,500)); });
    if (chip) guard = await guardPage(page, { probing: true, job: 'almagest ' + JSON.stringify(flags), build: buildId('src'),
      lane: process.env.GPU_LANE });
    await page.addInitScript({content:'('+recordDevice.toString()+')();('+watchPipelines.toString()+')(GPUDevice.prototype,globalThis.deviceRecord);'});
    if (!target) await page.addInitScript(() => {
      const keys = new Set();
      addEventListener('keydown', event => keys.add(event.code));
      addEventListener('keyup', event => keys.delete(event.code));
      addEventListener('blur', () => keys.clear());
      globalThis.heldKeys = keys;
    });
    await page.route('**/*', route => {
      const target = new URL(route.request().url());
      return target.origin === new URL(url).origin ? route.continue() : route.abort();
    });
    if (target) return await (await import('./remote.mjs')).published(page,url,flags,close);
    page.on('crash', () => console.error('Page crashed'));
    console.error('Waiting for the renderer');
    await waitForEngine(page,url + '?menu=0&scenario=spiral',timeout(flags));
    const info = await page.evaluate(async () => {
      const ui = window.__interface, e = ui.digicam.engine;
      if (!e) throw Error(ui.digicam.fault.text);
      const s = e.session, r = s.renderer;
      const {Tap} = await import('/src/app/measure/tap.ts');
      const rec = globalThis.deviceRecord;
      rec.tap = new Tap(r.device, {stamps:!globalThis.paced, boundary(encoder,when,label) {
        if (!rec.capture || rec.capture[when] !== label) return;
        const {copy} = rec.capture;
        rec.capture = undefined;
        copy(encoder);
      }});
      const {pixels} = await import('/src/app/measure/subject.ts');
      const {readyForPicture} = await import('/tools/look/preview.mjs');
      const {rememberLevels} = await import('/src/ui/inspect-frame.ts');
      const frame = s.frame.bind(s);
      let index = 0;
      s.frame = (...args) => {
        rec.tapIndex=index;
        rec.tap.begin(index++);
        if (rec.tap.frames.length) {
          const latest = rec.tap.frames.pop();
          if (latest.submits) rec.frame = latest;
          rec.tap.frames.length = 0;
        }
        try {
          const result = frame(...args);
          if (result && !result.held && !result.preparing && (result.stands || r.bodies)) rememberLevels(e);
          if (rec.pause && !rec.capture && readyForPicture(e,result)) {
            rec.volumePending = r.resources.dustVolume.making;
            s.scriptedRafActive = true;
            if (rec.pause === 'capture') rec.picture = pixels(document.getElementById('galaxy-canvas'));
          }
          return result;
        } finally { rec.tap.end(); }
      };
      const a = r.gpu.adapter;
      if (!a || s.backend !== 'webgpu') throw Error('WebGPU required. Check the software browser and adapter');
      const {answerPlace}=await import('/src/ui/answer-place.ts');
      globalThis.answerPlace=()=>answerPlace(e);
      const { execute, environmentOf, jsonValue } = await import('/src/ui/commands.ts');
      globalThis.askAlmagest = async request => {
        const value = await execute(request, environmentOf(ui.digicam));
        ui.glass.ask();
        return JSON.parse(JSON.stringify(value ?? null, jsonValue));
      };
      return { adapter: ui.digicam.console.meta.graphics(), features: [...a.features],
        limits: Object.fromEntries(Object.keys(Object.getPrototypeOf(a.limits)).map(k=>[k,a.limits[k]])) };
    });
    info.startupMs = performance.now() - started;
    console.error(info.adapter, 'ready in', Math.round(info.startupMs), 'ms');
    if (!chip) info.software = await page.evaluate(async ({size,march}) => {
      const session = window.__interface.digicam.engine.session;
      const {preview} = await import('/tools/look/preview.mjs');
      const {GAS_MAP_R} = await import('/src/makers/galaxy/physics/dust/gas-maps.ts');
      const {world} = await import('/src/kinds/planet/land/relief.ts');
      const {makePage} = await import('/src/kinds/planet/land/page.ts');
      const worlds = new WeakMap();
      session.renderer.resources.body.makePage = ({land,radiusM,face,level,i,j}) => {
        let model = worlds.get(land);
        if (!model || model.radiusM !== radiusM) {
          model = world(land,radiusM);
          worlds.set(land,model);
        }
        return makePage(model,face,level,i,j);
      };
      return preview(session,size,GAS_MAP_R,march);
    },{size,march:flags.march});
    let captured = false;
    const execute = ask => {
      if (!['state','read','where','check','near','views','frame','lod','pixel','page','physics'].includes(ask.name)) captured = false;
      return page.evaluate(q => globalThis.askAlmagest(q),ask);
    };
    const ready = async flags => {
      await page.evaluate(async pause => {
        const session = window.__interface.digicam.engine.session;
        if (session.renderer.bodies) {
          const resources = session.renderer.resources;
          await resources.bodiesAsked;
          await resources.body.whole();
          if (!session.renderer.resources.body.scene) throw Error('The requested system did not compile. See the page errors');
        }
        globalThis.deviceRecord.pause = pause;
        session.scriptedRafActive = false;
        session.markDirty();
      }, flags.pause);
      console.error('Drawing',page.viewportSize());
      await page.waitForFunction(settled => {
        const e = window.__interface.digicam.engine, s = e.session;
        const volume = s.renderer.resources.dustVolume;
        if (volume.vt?.trouble) throw Error(volume.vt.trouble);
        if (!s.renderer.ready) throw Error(s.renderer.gpu.lastError || 'The renderer stopped');
        const t = s.lastTelemetry;
        return !e.trip && !e.coming && !e.arriving && !e.landing && !e.onward && !s.universe?.travelling && (globalThis.deviceRecord.pause ? s.scriptedRafActive : !s.dirty) && t && !t.held && !t.preparing && (!settled || s.atRest(performance.now()) && t.stands && !t.opticsPending);
      }, chip || !!flags.settled, {timeout: timeout(flags)}).catch(async error=>{
        if (error.name !== 'TimeoutError') throw error;
        const pending = await page.evaluate(()=>{
          const e = window.__interface.digicam.engine, s = e.session;
          const compiling = [...globalThis.deviceRecord.pending.values()].map(p=>p.label);
          return {compiling,travelling:!!(e.trip || e.arriving || e.coming || e.onward || e.landing || s.universe?.travelling),
            waitingForTree:!!s.renderer.resources.dustVolume.vt?.awaiting,refining:s.isRefining};
        });
        throw Error('Frame not ready within '+timeout(flags)/1000+' s. Inspect frame or increase --within. '+JSON.stringify(pending));
      });
      console.error('Waiting for the submitted work');
      await page.evaluate(async () => {
        const rec = globalThis.deviceRecord;
        if (rec.picture) await rec.picture;
        else await window.__galaxyRenderer.waitForGpuIdle();
        const records = await rec.tap.finish();
        rec.frame = records.findLast(record=>record.submits) ?? rec.frame;
      });
    };
    const resize = async ({width,height}) => {
      if (Math.max(width,height) > info.limits.maxTextureDimension2D) usage('Reduce --size below the device texture limit');
      await page.setViewportSize({ width,height });
      await page.evaluate(d => window.__interface.digicam.engine.session.setCamera(d),{width,height});
    };
    const draw = async (d, flags) => { await resize(d); await ready(flags); };
    const pause = () => page.evaluate(()=>{
      window.__interface.digicam.engine.session.scriptedRafActive = true;
    });
    const prepare = async (d, flags) => {
      if (chip) {
        permitted();
        await probe(scale => draw({ width:Math.ceil(d.width*scale), height:Math.ceil(d.height*scale) },flags),
          () => page.evaluate(async () => { await globalThis.paced.idle(); return globalThis.paced.costs(true); }), {state:guard});
      }
      if (chip) permitted();
      await draw(d,flags);
      if (chip) await pause();
    };
    const measure = async flags => {
      if (!captured || flags.settled) {
        await prepare(page.viewportSize(),{...flags,pause:!chip && !flags.settled});
        captured = !chip && !flags.settled;
      }
    };
    if (chip) await prepare(size,flags);
    const look = async ({args,flags}, out) => {
      if (args.length) await execute(parse(['go',...args]));
      if (flags.view) await execute(parse(['view',flags.view]));
      if (flags.band) await page.evaluate(async band => {
        const ids = band.split(',');
        if (![1,3].includes(ids.length)) throw Error('Give one band or three comma-separated bands');
        const {REGISTERED_BANDS} = await import('/src/makers/galaxy/spectra.ts');
        const choices = REGISTERED_BANDS.map(b=>b.id);
        if (ids.some(id=>!choices.includes(id))) throw Error('Choose bands from '+choices.join(', '));
        const s = window.__interface.digicam.engine.session;
        s.customBands = ids.length === 1 ? Array(3).fill(band) : ids;
        s.applySurveyPreset('custom_bands');
      },flags.band);
      const d = flags.size ? dimensions(flags.size) : page.viewportSize();
      await prepare(d,{...flags,pause:!chip && !flags.settled && !flags.page && 'capture'});
      const result = await page.evaluate(async ({whole,describe}) => {
        const e = window.__interface.digicam.engine, s = e.session;
        const {paintView} = await import('/src/ui/view-picture.ts');
        let numbers = await paintView(e,document.getElementById('debug-overlay'));
        const {selectedView,findView} = await import('/src/engine/views.ts');
        const view = findView(String(selectedView(s)));
        if (view.channel) {
          const {levelCounts} = await import('/tools/look/preview.mjs');
          const channel = s.debug.octreeChannel;
          numbers = levelCounts(channel === 'stars' ? s.renderer.getDebugOctreeBoxes() : s.renderer.getDebugOctree(channel).nodes);
        }
        if (view.name === 'photometric') numbers = {bandWavelengthsUm:s.obs.bandWavelengthsUm};
        const source = document.getElementById('galaxy-canvas');
        const {pixels:readPixels} = await import('/src/app/measure/subject.ts');
        const rec = globalThis.deviceRecord;
        const pixels = await (rec.pause ? rec.picture : readPixels(source));
        rec.picture = undefined;
        const canvas = document.createElement('canvas');
        canvas.width = pixels.width; canvas.height = pixels.height;
        const ctx = canvas.getContext('2d');
        ctx.putImageData(new ImageData(pixels.data, pixels.width, pixels.height),0,0);
        let png;
        if (whole) {
          canvas.id = 'captured-scene';
          canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
          source.after(canvas);
        } else {
          ctx.drawImage(document.getElementById('debug-overlay'),0,0,canvas.width,canvas.height);
          png = canvas.toDataURL().split(',')[1];
        }
        const volumePending = rec.pause ? rec.volumePending : s.renderer.resources.dustVolume.making;
        const regions=describe ? (await import('/src/ui/picture-regions.ts')).pictureRegions(e) : undefined;
        return {png,numbers,regions,volumePending,view:view.name,colours:view.colours,landLayers:s.renderer.landLayers,preview:volumePending || !s.atRest(performance.now()), width:pixels.width,height:pixels.height, quality:s.qualityTier, bands:s.obs.bandIds,
          seed:s.params.seed, seconds:e.whereabouts().seconds, scene:e.name(), frame:s.telemetry};
      }, {whole:!!flags.page,describe:!!flags.describe});
      const bytes = flags.page ? await page.screenshot() : Buffer.from(result.png,'base64');
      if (flags.page) await page.evaluate(() => document.getElementById('captured-scene')?.remove());
      delete result.png;
      if (result.volumePending) console.error('Preview while the volume builds. Use --settled for the full march.');
      if (out) writeFileSync(out,bytes);
      captured = !chip && !flags.settled && !flags.page;
      return { ...result, out, ...info, errors, elapsedMs:performance.now()-started };
    };
    async function run(request) {
      const {name,args,flags} = request;
      if (name === 'look') {
        return look(request,flags.out ?? 'look.png');
      }
      if (name === 'film') {
        const path = filmPath(JSON.parse(readFileSync(args[0],'utf8')));
        const frames = [];
        for (const item of path) {
          for (const command of item) await execute(command);
          frames.push(await look({args:[],flags},(flags.out ?? 'film').replace(/\.png$/,'') + '-' + String(frames.length).padStart(4,'0') + '.png'));
        }
        if (flags.strip) await (await import('./compare.mjs')).strip(frames.map(f=>f.out),flags.out ?? 'strip.png');
        return { frames,strip:flags.strip ? flags.out ?? 'strip.png' : undefined };
      }
      if (name === 'gen' && args[0] === 'trace') await measure(flags);
      if (name === 'profile' && args[0] === 'cpu') await begin();
      if (name === 'profile') return (await import('./profile.mjs')).profile(page,request,execute,measure);
      if (name === 'buffer' || name === 'texture') return (await import('./resources.mjs')).resource(page,request,measure);
      if (name === 'export' || name === 'copy') {
        const text = await page.evaluate(async () => {
          const {historyText} = await import('/src/ui/console-history.ts');
          return historyText(window.__interface.digicam.console);
        });
        if (name === 'copy') return {text};
        const out = flags.out ?? 'console.txt';
        writeFileSync(out,text);
        return {out};
      }
      if (name === 'page') return {...await execute(request), keys: await page.evaluate(()=>[...globalThis.heldKeys])};
      if (name === 'frame' && !await page.evaluate(()=>!!window.__interface.digicam.engine.session.lastTelemetry)) {
        await begin();
        await page.waitForFunction(()=>!!window.__interface.digicam.engine.session.lastTelemetry,null,{timeout:timeout(flags)});
      }
      if (name === 'lod' || name === 'pixel') await measure(flags);
      if (name === 'pixel' && flags.why) {
        const pick = await execute(request);
        const light = await page.evaluate(async ({x,y})=>{
          const s = window.__interface.digicam.engine.session, stages = [];
          for (const stage of ['raster','tauV','scene','optics','calibrated']) {
            const {planar,fluxUnit,width,height,pixelScaleArcsec} = await s.readback({stage});
            const i = Math.floor((y+.5)*height/s.camera.height)*width + Math.floor((x+.5)*width/s.camera.width);
            const values = Array.from({length:planar.length/(width*height)},(_,k)=>planar[i+k*width*height]);
            stages.push({stage,fluxUnit,pixelScaleArcsec,values:values.map(v=>Number.isFinite(v)?v:String(v))});
          }
          const [seconds,fNumber,,iso,count] = await s.renderer.readExposurePlan();
          return {stages,exposure:{seconds,fNumber,iso,count}};
        },pick);
        return {...pick,light};
      }
      if (name === 'frame') {
        const frame = await execute(request);
        const details = await page.evaluate(()=>{
          const {frame,pending} = globalThis.deviceRecord;
          return {record:frame,compiling:[...pending.values()].map(({label,startMs})=>({label,elapsedMs:performance.now()-startMs}))};
        });
        return {...frame,errors:[...frame.errors,...errors],...details};
      }
      return execute(request);
    }
    const begin = async () => {
      if (chip) await prepare(page.viewportSize(),flags);
      captured = false;
      return page.evaluate(()=> {
        const s = window.__interface.digicam.engine.session;
        globalThis.deviceRecord.pause = false;
        s.scriptedRafActive = false;
        s.markDirty();
      });
    };
    const guardRequest = () => { if (chip) { permitted(); lock.touch(); } };
    const sample=async count=>{
      const {sampleFrames}=await import('./frame-samples.mjs');
      if (chip) await prepare(page.viewportSize(),flags);
      captured=false;
      return page.evaluate(sampleFrames,count);
    };
    return { run, close, page, sample, context:()=>page.evaluate(()=>globalThis.answerPlace()), info, begin, guardRequest, pause:chip ? pause : undefined, onDeath: stop => { browser.on('disconnected',stop); page.on('crash',stop); } };
  } catch (error) { await close(); throw error; }
}
