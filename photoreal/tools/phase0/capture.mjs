import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { freePort } from '../free-port.mjs';

const [root, tmp] = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(join(tmp, 'jobs.json')));
const server = await createServer({
  root, configFile: false, envFile: false, cacheDir: join(tmp, 'vite'),
  define: { __ROSSE_BUILD_SOURCE__: JSON.stringify({mode:'development'}) },
  server: { host: '127.0.0.1', port: await freePort(), strictPort: true, hmr: false },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({channel:'chrome', args:[
    '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist',
    '--disable-crash-reporter', '--disk-cache-dir='+join(tmp,'chrome-cache'),
  ]});
  for (const mode of process.argv.includes('--on-only') ? [1] : [0,1]) {
    const page = await browser.newPage({viewport:{width:384,height:384}});
    page.on('pageerror', e => console.error(e.message));
    page.on('console', m => { if (m.type()==='error') console.error(m.text().slice(0,350)); });
    await page.goto(server.resolvedUrls.local[0]+'headless.html?g1b='+mode+'&g2='+mode);
    await page.waitForFunction(()=>window.__galaxySession, null, {timeout:90000});
    for (const [i, job] of jobs.entries()) {
      const file = join(tmp, i+'-'+mode);
      console.log(i, job.id, mode);
      const {frames, ...meta} = await page.evaluate(async ({j,mode})=>{
        const s = window.__galaxySession;
        const flags = await import('/src/photometric/physics/galaxy-model.ts');
        const {instrumentFor} = await import('/src/rosse-core/camera-state.ts');
        if (+flags.USE_GAS_FIELD!==mode || +(flags.USE_D1_DUST || flags.USE_GALAXY_POTENTIAL)!==mode)
          throw Error('Experiment flags changed');
        s.setScene({preset:j.preset, params:j.params});
        if (j.bulgeLight !== undefined) {
          // Solve in surviving mass space, including the young light
          // fraction. Set the pitch residual against the final mass model.
          const p = {...s.state().params};
          let lo=0, hi=1;
          for (let step=0; step<24; ++step) {
            p.bulge=(lo+hi)/2;
            if (flags.stellarBudget(p).bulgeLight<j.bulgeLight) lo=p.bulge;
            else hi=p.bulge;
          }
          let bar = {};
          if (j.barPrior) {
            const {votedBar} = await import('/src/photometric/from-votes-photometric.ts');
            const {incidence, a2, extent} = j.barPrior;
            bar = votedBar(p, incidence, a2, extent);
            bar.bpPseudobulge = .46 * bar.bar;
          }
          s.setScene({params:{bulge:p.bulge,pitchDeg:p.pitchDeg,...bar}});
        }
        s.setInstrument({surveyPreset:j.survey,obs:{
          cameraPreset:j.camera, redshiftZ:j.z, distanceMpc:j.distance, autoExposure:false,
          enableDeepField:j.part==='deep field', freezeDetectorNoise:true,
        }});
        if (j.survey==='custom_bands') {
          const {REGISTERED_BANDS} = await import('/src/photometric/generated/config.ts');
          const bands = j.rgb.map(b=>REGISTERED_BANDS.find(v=>v.id==='jwst.nircam.'+b));
          s.setInstrument({obs:{bandIds:bands.map(b=>b.id),
            bandWavelengthsUm:bands.map(b=>b.effectiveWavelengthUm)}});
        }
        s.setCamera({inclDeg:j.inc, paDeg:j.pa, panGal:j.part==='deep field'?[10,0,0]:[0,0,0]});
        const {obs,params} = s.state();
        const device = instrumentFor(obs);
        if(device.presetId!==j.camera || !obs.bandIds.every((b,k)=>b.toLowerCase().endsWith('.'+j.rgb[k])))
          throw Error('Instrument mismatch '+JSON.stringify([device.presetId,obs.bandIds]));
        const stack = obs.stackCount || device.stackCount;
        const seconds = j.seconds || Array(3).fill((obs.exposureTimeSec || device.exposureTimeSec)*stack);
        const frames=[];
        for (const t of new Set(seconds)) {
          s.setInstrument({obs:{exposureTimeSec:t/stack,stackCount:stack}});
          const r = await s.readback({width:j.size,height:j.size,stage:'optics',geometryPolicy:'literal',pixelScaleArcsec:j.scale});
          if (r.fluxUnit!=='nMgy/px' || r.shape.join()!==[3,j.size,j.size].join()) throw Error('Unexpected tap');
          frames.push([t,r.b64]);
        }
        if (Math.abs(obs.distanceMpc/(1+obs.redshiftZ)**2/j.distance-1)>1e-4 || params.kpcPerUnit!==j.params.kpcPerUnit) throw Error("Scale mismatch");
        const audit = j.bulgeLight === undefined ? {} : {spec:params,mass:flags.stellarBudget(params).stellarMass,bt:flags.stellarBudget(params).bulgeLight};
        return {frames,...audit,seeing:device.seeingFwhmArcsec,nStellar:params.nStellar,seconds,stack,backend:s.backend,seed:params.seed,bands:obs.bandIds};
      },{j:job,mode});
      const data = new Map(frames.map(([t,b])=>[t,Buffer.from(b,'base64')]));
      const plane=job.size*job.size*4;
      writeFileSync(file+'.bin',Buffer.concat(meta.seconds.map((t,k)=>data.get(t).subarray(k*plane,(k+1)*plane))));
      writeFileSync(file+'.json',JSON.stringify(meta));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
